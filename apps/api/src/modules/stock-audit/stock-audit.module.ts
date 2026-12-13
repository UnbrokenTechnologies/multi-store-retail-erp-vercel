import { Body, ConflictException, Controller, Get, Module, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { calculateAuditVariances, validateAuditApprovalDecision, type AuditSessionStatus } from '@multi-store-retail-erp/audit-engine';
import { isCompanyWideRole } from '@multi-store-retail-erp/rbac';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { CreateAuditCountSchema } from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { InventoryModule, InventoryService } from '../inventory/inventory.module';

const CreateAuditSessionSchema = z.object({
  locationId: z.string().uuid(),
  blind: z.boolean().default(true),
  auditorEmployeeIds: z.array(z.string().uuid()).optional(),
});

const DecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'recount_requested']),
  notes: z.string().max(300).optional(),
});

@ApiTags('Stock Audit')
@ApiBearerAuth()
@Controller('stock-audit')
export class StockAuditController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly inventoryService: InventoryService,
  ) {}

  @Get('sessions')
  @RequirePermissions('audit.sessions:view', 'audit.approvals:view')
  @ApiOperation({ summary: 'List stock audit sessions scoped to authorized stores/assignments' })
  async listSessions(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const [sessionsRes, assignRes] = await Promise.all([
      db.from('audit_sessions').select('*').eq('tenant_id', tid).order('created_at', { ascending: false }),
      db.from('audit_assignments').select('session_id, employee_id').eq('tenant_id', tid),
    ]);

    const sessions = unwrapSupabase(sessionsRes, 'List audit sessions');
    const assignments = assignRes.data ?? [];

    const visible = isCompanyWideRole(user)
      ? sessions
      : sessions.filter((s) => {
          const inLoc = user.locationIds.includes(s.location_id as string);
          const sessionAssigns = assignments.filter((a) => a.session_id === s.id);
          if (user.roles.includes('Stock Auditor') && sessionAssigns.length > 0) {
            return sessionAssigns.some((a) => a.employee_id === user.employeeId);
          }
          return inLoc;
        });

    return visible.map((s) => ({
      id: s.id,
      locationId: s.location_id,
      status: s.status,
      blind: s.blind,
      createdAt: s.created_at,
    }));
  }

  @Post('sessions')
  @RequirePermissions('audit.sessions:create')
  @ApiOperation({ summary: 'Create stock audit session and assign auditors' })
  async createSession(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateAuditSessionSchema))
    body: z.infer<typeof CreateAuditSessionSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    const db = this.supabaseService.admin;
    const session = unwrapSupabase(
      await db
        .from('audit_sessions')
        .insert({
          tenant_id: tid,
          location_id: body.locationId,
          blind: body.blind,
          status: 'in_progress',
        })
        .select()
        .single(),
      'Create audit session',
    );
    if (body.auditorEmployeeIds?.length) {
      await db.from('audit_assignments').insert(
        body.auditorEmployeeIds.map((employeeId) => ({
          tenant_id: tid,
          session_id: session.id,
          employee_id: employeeId,
        })),
      );
    }
    return session;
  }

  @Post('counts')
  @RequirePermissions('audit.counts:create')
  @ApiOperation({ summary: 'Submit physical stock count without altering central stock until approved' })
  async submitCount(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateAuditCountSchema))
    body: z.infer<typeof CreateAuditCountSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const session = unwrapSupabase(
      await db.from('audit_sessions').select('*').eq('tenant_id', tid).eq('id', body.sessionId).single(),
      'Lookup audit session',
    );
    if (session.status === 'approved' || session.status === 'rejected') {
      throw new ConflictException(`Cannot modify counts after session is ${session.status}`);
    }
    resolveLocationAccess(user, session.location_id as string);

    const { data: bal } = await db
      .from('stock_balances')
      .select('quantity')
      .eq('tenant_id', tid)
      .eq('location_id', session.location_id)
      .eq('variant_id', body.variantId)
      .maybeSingle();

    const expectedQty = Number(bal?.quantity ?? 0);
    return unwrapSupabase(
      await db
        .from('audit_counts')
        .insert({
          tenant_id: tid,
          session_id: body.sessionId,
          location_id: session.location_id,
          variant_id: body.variantId,
          expected: expectedQty,
          counted: body.countedQuantity,
          status: 'pending',
        })
        .select()
        .single(),
      'Submit audit count',
    );
  }

  @Post('sessions/:id/submit')
  @RequirePermissions('audit.counts:create', 'audit.sessions:edit')
  @ApiOperation({ summary: 'Submit completed audit session for manager review and variance calculation' })
  async submitForApproval(@CurrentUser() user: AuthenticatedContext, @Param('id') sessionId: string) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const [sessionRes, countsRes] = await Promise.all([
      db.from('audit_sessions').select('*').eq('tenant_id', tid).eq('id', sessionId).single(),
      db.from('audit_counts').select('*').eq('tenant_id', tid).eq('session_id', sessionId),
    ]);
    const session = unwrapSupabase(sessionRes, 'Lookup session');
    resolveLocationAccess(user, session.location_id as string);

    const variance = calculateAuditVariances(
      (countsRes.data ?? []).map((c) => ({
        variantId: c.variant_id as string,
        expectedQuantity: Number(c.expected),
        countedQuantity: Number(c.counted),
      })),
    );

    await db.from('audit_sessions').update({ status: 'submitted' }).eq('tenant_id', tid).eq('id', sessionId);
    return { sessionId, status: 'submitted', variance };
  }

  @Post('sessions/:id/decision')
  @RequirePermissions('audit.approvals:approve', 'audit.approvals:reject')
  @ApiOperation({ summary: 'Approve, reject, or request recount for stock audit session' })
  async decide(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') sessionId: string,
    @Body(new ZodValidationPipe(DecisionSchema)) body: z.infer<typeof DecisionSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const session = unwrapSupabase(
      await db.from('audit_sessions').select('*').eq('tenant_id', tid).eq('id', sessionId).single(),
      'Lookup audit session',
    );
    resolveLocationAccess(user, session.location_id as string);

    if (body.decision === 'recount_requested') {
      await db
        .from('audit_sessions')
        .update({ status: 'recount_requested' })
        .eq('tenant_id', tid)
        .eq('id', sessionId);
      return { sessionId, decision: 'recount_requested', adjustedCount: 0 };
    }

    try {
      validateAuditApprovalDecision({
        currentStatus: session.status as AuditSessionStatus,
        countedByEmployeeIds: [],
        approverEmployeeId: user.employeeId,
        allowSelfApproval: isCompanyWideRole(user),
      });
    } catch (err) {
      throw new ConflictException(err instanceof Error ? err.message : 'Invalid audit decision');
    }

    await db.from('audit_approvals').insert({
      tenant_id: tid,
      session_id: sessionId,
      employee_id: user.employeeId,
      decision: body.decision,
      notes: body.notes ?? null,
    });

    if (body.decision === 'rejected') {
      await db.from('audit_sessions').update({ status: 'rejected' }).eq('tenant_id', tid).eq('id', sessionId);
      return { sessionId, decision: 'rejected', adjustedCount: 0 };
    }

    const counts = unwrapSupabase(
      await db.from('audit_counts').select('*').eq('tenant_id', tid).eq('session_id', sessionId),
      'Fetch session counts',
    );

    const variances: Array<{ variantId: string; delta: number }> = [];
    for (const count of counts) {
      const { data: liveBal } = await db
        .from('stock_balances')
        .select('quantity')
        .eq('tenant_id', tid)
        .eq('location_id', session.location_id)
        .eq('variant_id', count.variant_id)
        .maybeSingle();

      const liveQty = Number(liveBal?.quantity ?? 0);
      const counted = Number(count.counted);
      const delta = Math.round((counted - liveQty) * 1000) / 1000;
      if (delta !== 0) {
        await this.inventoryService.applyMovement({
          tenantId: tid,
          locationId: session.location_id as string,
          variantId: count.variant_id as string,
          quantityDelta: delta,
          eventKey: `audit-approve:${sessionId}:${count.id}`,
          reason: 'audit_adjustment',
          allowNegative: false,
        });
        variances.push({ variantId: count.variant_id as string, delta });
      }
      await db.from('audit_counts').update({ status: 'approved' }).eq('tenant_id', tid).eq('id', count.id);
    }

    await db.from('audit_sessions').update({ status: 'approved' }).eq('tenant_id', tid).eq('id', sessionId);
    return { sessionId, decision: 'approved', adjustedCount: variances.length, variances };
  }
}

@Module({
  imports: [InventoryModule],
  controllers: [StockAuditController],
})
export class StockAuditModule {}
