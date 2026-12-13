import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Module,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { isCompanyWideRole } from '@multi-store-retail-erp/rbac';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { normalizeAadhaar } from '@multi-store-retail-erp/utils';
import {
  InviteEmployeeSchema,
  UpdateEmployeeProfileSchema,
} from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { AppCacheService } from '../../common/app-cache.service';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const ToggleActiveSchema = z.object({ active: z.boolean() });
const UpdateEmployeeRolesSchema = z.object({
  roleIds: z.array(z.string().uuid()).min(1),
  locationIds: z.array(z.string().uuid()).min(1).optional(),
});
const SetEmployeePasswordSchema = z.object({
  password: z.string().min(12),
});

const EMPLOYEE_PROFILES_KEY = 'hr.employee_profiles';

type EmployeeProfileInput = NonNullable<z.infer<typeof InviteEmployeeSchema>['profile']>;

function cleanNullableText(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function sanitizeEmployeeProfile(
  input?: EmployeeProfileInput | null,
  fallback?: { designation?: string; phone?: string },
): Record<string, unknown> {
  const aadhaarRaw = cleanNullableText(input?.aadhaarNumber);
  const panRaw = cleanNullableText(input?.panNumber);
  const ifscRaw = cleanNullableText(input?.ifscCode);

  return {
    department: cleanNullableText(input?.department),
    designation: cleanNullableText(input?.designation) ?? cleanNullableText(fallback?.designation),
    dateOfJoining: cleanNullableText(input?.dateOfJoining),
    employmentType: input?.employmentType ?? 'full_time',
    phone: cleanNullableText(input?.phone) ?? cleanNullableText(fallback?.phone),
    alternatePhone: cleanNullableText(input?.alternatePhone),
    personalEmail: cleanNullableText(input?.personalEmail),
    dateOfBirth: cleanNullableText(input?.dateOfBirth),
    gender: input?.gender ?? null,
    bloodGroup: cleanNullableText(input?.bloodGroup),
    maritalStatus: input?.maritalStatus ?? null,
    fatherOrGuardianName: cleanNullableText(input?.fatherOrGuardianName),
    qualification: cleanNullableText(input?.qualification),
    specialization: cleanNullableText(input?.specialization),
    passingYear: cleanNullableText(input?.passingYear),
    address: cleanNullableText(input?.address),
    city: cleanNullableText(input?.city),
    stateName: cleanNullableText(input?.stateName),
    pincode: cleanNullableText(input?.pincode),
    permanentAddress: cleanNullableText(input?.permanentAddress),
    emergencyContactName: cleanNullableText(input?.emergencyContactName),
    emergencyContactRelation: cleanNullableText(input?.emergencyContactRelation),
    emergencyContactPhone: cleanNullableText(input?.emergencyContactPhone),
    aadhaarNumber: aadhaarRaw ? normalizeAadhaar(aadhaarRaw) : null,
    aadhaarFrontPhotoUrl: cleanNullableText(input?.aadhaarFrontPhotoUrl),
    aadhaarBackPhotoUrl: cleanNullableText(input?.aadhaarBackPhotoUrl),
    panNumber: panRaw ? panRaw.toUpperCase() : null,
    panPhotoUrl: cleanNullableText(input?.panPhotoUrl),
    employeePhotoUrl: cleanNullableText(input?.employeePhotoUrl),
    signatureUrl: cleanNullableText(input?.signatureUrl),
    bankName: cleanNullableText(input?.bankName),
    bankAccountNumber: cleanNullableText(input?.bankAccountNumber),
    ifscCode: ifscRaw ? ifscRaw.toUpperCase() : null,
    uanNumber: cleanNullableText(input?.uanNumber),
    esicNumber: cleanNullableText(input?.esicNumber),
  };
}

function assertUniqueStatutoryIds(
  profileMap: Record<string, Record<string, unknown>>,
  nextAadhaar: string | null,
  nextPan: string | null,
  excludeEmployeeId?: string,
): void {
  for (const [empId, existing] of Object.entries(profileMap)) {
    if (excludeEmployeeId && empId === excludeEmployeeId) continue;
    const existingAadhaar = existing?.aadhaarNumber as string | null | undefined;
    if (nextAadhaar && existingAadhaar && normalizeAadhaar(existingAadhaar) === nextAadhaar) {
      throw new ConflictException('Another employee is already registered with this Aadhaar number');
    }
    const existingPan = existing?.panNumber as string | null | undefined;
    if (nextPan && existingPan && existingPan.trim().toUpperCase() === nextPan) {
      throw new ConflictException('Another employee is already registered with this PAN number');
    }
  }
}

@ApiTags('Employees')
@ApiBearerAuth()
@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cache: AppCacheService,
  ) {}

  @Get()
  @RequirePermissions('company.employees:view')
  @ApiOperation({ summary: 'List company employees with roles, store scope, and corporate KYC profiles' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return this.cache.getOrLoad(`employees:${tid}`, 30_000, async () => {
      const db = this.supabaseService.admin;
      const [empRes, empRolesRes, empLocsRes, rolesRes, profilesRes] = await Promise.all([
        db
          .from('employees')
          .select('id, employee_code, name, active, created_at, user_id')
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false }),
        db.from('employee_roles').select('employee_id, role_id').eq('tenant_id', tid),
        db.from('employee_locations').select('employee_id, location_id').eq('tenant_id', tid),
        db.from('roles').select('id, name').eq('tenant_id', tid),
        db.from('settings').select('value').eq('tenant_id', tid).eq('key', EMPLOYEE_PROFILES_KEY).maybeSingle(),
      ]);

      const employees = unwrapSupabase(empRes, 'List employees');
      const roleNameById = new Map((rolesRes.data ?? []).map((r) => [r.id as string, r.name as string]));
      const profileMap = (profilesRes.data?.value ?? {}) as Record<string, Record<string, unknown>>;

      return employees.map((e) => {
        const empRoles = (empRolesRes.data ?? []).filter((er) => er.employee_id === e.id);
        return {
          ...e,
          roleIds: empRoles.map((er) => er.role_id as string),
          roles: empRoles.map((er) => roleNameById.get(er.role_id as string) ?? 'Unknown'),
          locationIds: (empLocsRes.data ?? [])
            .filter((el) => el.employee_id === e.id)
            .map((el) => el.location_id as string),
          profile: profileMap[e.id as string] ?? null,
        };
      });
    });
  }

  @Post('invite')
  @RequirePermissions('company.employees:create')
  @ApiOperation({ summary: 'Invite or create a company employee with corporate KYC, documents, and salary' })
  async invite(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(InviteEmployeeSchema)) body: z.infer<typeof InviteEmployeeSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;

    if (!isCompanyWideRole(user)) {
      for (const locId of body.locationIds) {
        if (!user.locationIds.includes(locId)) {
          throw new ForbiddenException(`Cannot assign store/location ${locId} outside your scope`);
        }
      }
    }

    const sanitizedProfile = sanitizeEmployeeProfile(body.profile, {
      designation: body.designation,
      phone: body.phone,
    });

    const profileRes = await db
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', EMPLOYEE_PROFILES_KEY)
      .maybeSingle();
    const profileMap = { ...((profileRes.data?.value ?? {}) as Record<string, Record<string, unknown>>) };

    assertUniqueStatutoryIds(
      profileMap,
      sanitizedProfile.aadhaarNumber as string | null,
      sanitizedProfile.panNumber as string | null,
    );

    const authRes = body.password
      ? await db.auth.admin.createUser({
          email: body.email,
          password: body.password,
          email_confirm: true,
        })
      : await db.auth.admin.inviteUserByEmail(body.email);

    if (authRes.error || !authRes.data.user) {
      throw new BadRequestException(
        authRes.error?.message ?? 'Unable to provision employee via Supabase Auth',
      );
    }

    let employee: Record<string, unknown>;
    try {
      employee = unwrapSupabase(
        await db
          .from('employees')
          .insert({
            tenant_id: tid,
            user_id: authRes.data.user.id,
            employee_code: body.employeeCode,
            name: body.name,
            active: true,
          })
          .select()
          .single(),
        'Create employee',
      ) as Record<string, unknown>;
    } catch (err) {
      await db.auth.admin.deleteUser(authRes.data.user.id);
      throw err;
    }

    const nowIso = new Date().toISOString();
    profileMap[employee.id as string] = {
      employeeId: employee.id,
      email: body.email,
      ...sanitizedProfile,
      updatedAt: nowIso,
    };

    await Promise.all([
      db.from('employee_roles').insert(
        body.roleIds.map((roleId) => ({
          tenant_id: tid,
          employee_id: employee.id,
          role_id: roleId,
        })),
      ),
      db.from('employee_locations').insert(
        body.locationIds.map((locationId) => ({
          tenant_id: tid,
          employee_id: employee.id,
          location_id: locationId,
        })),
      ),
      db.from('settings').upsert(
        { tenant_id: tid, key: EMPLOYEE_PROFILES_KEY, value: profileMap },
        { onConflict: 'tenant_id,key' },
      ),
      db.from('employee_logs').insert({
        tenant_id: tid,
        employee_id: user.employeeId,
        action: 'employee:invite',
        details: {
          targetEmployeeId: employee.id,
          employeeCode: body.employeeCode,
          designation: sanitizedProfile.designation ?? null,
          department: sanitizedProfile.department ?? null,
          hasAadhaar: Boolean(sanitizedProfile.aadhaarNumber),
          hasPan: Boolean(sanitizedProfile.panNumber),
          hasPhoto: Boolean(sanitizedProfile.employeePhotoUrl),
          hasSignature: Boolean(sanitizedProfile.signatureUrl),
        },
      }),
    ]);

    if (body.salaryStructure) {
      const existing = await db
        .from('settings')
        .select('value')
        .eq('tenant_id', tid)
        .eq('key', 'hr.salary_structures')
        .maybeSingle();
      const map = { ...((existing.data?.value ?? {}) as Record<string, unknown>) };
      map[employee.id as string] = {
        employeeId: employee.id,
        ...body.salaryStructure,
      };
      await db
        .from('settings')
        .upsert({ tenant_id: tid, key: 'hr.salary_structures', value: map }, { onConflict: 'tenant_id,key' });
      this.cache.invalidate(`hr:bucket:${tid}:hr.salary_structures`);
    }

    this.cache.invalidate(`employees:${tid}`);
    this.cache.invalidate(`reports:dashboard:${tid}`);
    return {
      ...employee,
      profile: profileMap[employee.id as string],
    };
  }

  @Patch(':id/profile')
  @RequirePermissions('company.employees:edit')
  @ApiOperation({ summary: 'Update corporate HR profile, address, qualification, Aadhaar/PAN, and KYC photos' })
  async updateProfile(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateEmployeeProfileSchema))
    body: z.infer<typeof UpdateEmployeeProfileSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const emp = unwrapSupabase(
      await db.from('employees').select('id, name, employee_code').eq('tenant_id', tid).eq('id', id).single(),
      'Lookup employee',
    );

    const profileRes = await db
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', EMPLOYEE_PROFILES_KEY)
      .maybeSingle();
    const profileMap = { ...((profileRes.data?.value ?? {}) as Record<string, Record<string, unknown>>) };

    const sanitized = sanitizeEmployeeProfile(body.profile);
    assertUniqueStatutoryIds(
      profileMap,
      sanitized.aadhaarNumber as string | null,
      sanitized.panNumber as string | null,
      id,
    );

    const existingEntry = profileMap[id] ?? {};
    const updatedProfile: Record<string, unknown> = {
      ...existingEntry,
      ...sanitized,
      employeeId: id,
      updatedAt: new Date().toISOString(),
    };
    profileMap[id] = updatedProfile;

    let updatedName = emp.name as string;
    if (body.name && body.name.trim() && body.name.trim() !== updatedName) {
      updatedName = body.name.trim();
      await db.from('employees').update({ name: updatedName }).eq('tenant_id', tid).eq('id', id);
    }

    await Promise.all([
      db.from('settings').upsert(
        { tenant_id: tid, key: EMPLOYEE_PROFILES_KEY, value: profileMap },
        { onConflict: 'tenant_id,key' },
      ),
      db.from('employee_logs').insert({
        tenant_id: tid,
        employee_id: user.employeeId,
        action: 'employee:profile:update',
        details: {
          targetEmployeeId: id,
          employeeCode: emp.employee_code,
          hasAadhaar: Boolean(updatedProfile.aadhaarNumber),
          hasPan: Boolean(updatedProfile.panNumber),
        },
      }),
    ]);

    this.cache.invalidate(`employees:${tid}`);
    this.cache.invalidatePrefix(`auth:ctx:${tid}:`);
    return {
      ok: true,
      employeeId: id,
      name: updatedName,
      profile: updatedProfile,
    };
  }

  @Patch(':id/roles')
  @RequirePermissions('company.employees:edit')
  @ApiOperation({ summary: 'Update assigned RBAC roles and store/location assignments for an employee' })
  async updateRoles(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateEmployeeRolesSchema))
    body: z.infer<typeof UpdateEmployeeRolesSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;

    if (!isCompanyWideRole(user) && body.locationIds) {
      for (const locId of body.locationIds) {
        if (!user.locationIds.includes(locId)) {
          throw new ForbiddenException(`Cannot assign store/location ${locId} outside your scope`);
        }
      }
    }

    const emp = unwrapSupabase(
      await db.from('employees').select('id, user_id, name').eq('tenant_id', tid).eq('id', id).single(),
      'Lookup employee',
    );

    await db.from('employee_roles').delete().eq('tenant_id', tid).eq('employee_id', id);
    await db.from('employee_roles').insert(
      body.roleIds.map((roleId) => ({
        tenant_id: tid,
        employee_id: id,
        role_id: roleId,
      })),
    );

    if (body.locationIds && body.locationIds.length > 0) {
      await db.from('employee_locations').delete().eq('tenant_id', tid).eq('employee_id', id);
      await db.from('employee_locations').insert(
        body.locationIds.map((locationId) => ({
          tenant_id: tid,
          employee_id: id,
          location_id: locationId,
        })),
      );
    }

    await db.from('employee_logs').insert({
      tenant_id: tid,
      employee_id: user.employeeId,
      action: 'employee:roles:update',
      details: { targetEmployeeId: id, roleIds: body.roleIds, locationIds: body.locationIds ?? null },
    });

    this.cache.invalidate(`employees:${tid}`);
    this.cache.invalidatePrefix(`auth:ctx:${tid}:`);
    return { ok: true, employeeId: emp.id, roleIds: body.roleIds, locationIds: body.locationIds };
  }

  @Patch(':id/password')
  @RequirePermissions('company.employees:edit')
  @ApiOperation({ summary: 'Set or reset an employee portal login password' })
  async updatePassword(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(SetEmployeePasswordSchema))
    body: z.infer<typeof SetEmployeePasswordSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const emp = unwrapSupabase(
      await db.from('employees').select('id, user_id').eq('tenant_id', tid).eq('id', id).single(),
      'Lookup employee',
    );

    if (!emp.user_id) {
      throw new BadRequestException('Employee has no linked authentication user');
    }
    const { error } = await db.auth.admin.updateUserById(emp.user_id as string, {
      password: body.password,
      email_confirm: true,
    });
    if (error) {
      throw new BadRequestException(error.message);
    }

    await db.from('employee_logs').insert({
      tenant_id: tid,
      employee_id: user.employeeId,
      action: 'employee:password:set',
      details: { targetEmployeeId: id },
    });

    this.cache.invalidatePrefix(`auth:ctx:${tid}:`);
    return { ok: true, employeeId: id };
  }

  @Patch(':id/status')
  @RequirePermissions('company.employees:edit')
  @ApiOperation({ summary: 'Activate or deactivate an employee and revoke active sessions' })
  async toggleStatus(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ToggleActiveSchema)) body: z.infer<typeof ToggleActiveSchema>,
  ) {
    const tid = resolveTenantId(user);
    if (user.employeeId === id) {
      throw new ForbiddenException('Cannot deactivate your own active session account');
    }
    const db = this.supabaseService.admin;
    const updated = unwrapSupabase(
      await db
        .from('employees')
        .update({ active: body.active })
        .eq('tenant_id', tid)
        .eq('id', id)
        .select()
        .single(),
      'Update employee status',
    );

    await db.from('employee_logs').insert({
      tenant_id: tid,
      employee_id: user.employeeId,
      action: body.active ? 'employee:activate' : 'employee:deactivate',
      details: { targetEmployeeId: id },
    });

    this.cache.invalidate(`employees:${tid}`);
    this.cache.invalidate(`reports:dashboard:${tid}`);
    this.cache.invalidatePrefix(`auth:ctx:${tid}:`);
    return updated;
  }

  @Post(':id/revoke-sessions')
  @RequirePermissions('company.employees:edit')
  @ApiOperation({ summary: 'Revoke all active auth sessions for an employee' })
  async revokeSessions(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const emp = unwrapSupabase(
      await db.from('employees').select('id, user_id').eq('tenant_id', tid).eq('id', id).single(),
      'Lookup employee',
    );

    if (emp.user_id) {
      await db.auth.admin.updateUserById(emp.user_id as string, {
        ban_duration: '1s',
      });
    }

    await db.from('employee_logs').insert({
      tenant_id: tid,
      employee_id: user.employeeId,
      action: 'employee:revoke_sessions',
      details: { targetEmployeeId: id },
    });

    this.cache.invalidatePrefix(`auth:ctx:${tid}:`);
    return { ok: true, employeeId: id };
  }

  @Get(':id/logs')
  @RequirePermissions('company.employees:view')
  @ApiOperation({ summary: 'View employee activity and login history' })
  async getLogs(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('employee_logs')
        .select('*')
        .eq('tenant_id', tid)
        .eq('employee_id', id)
        .order('created_at', { ascending: false })
        .limit(100),
      'Employee logs',
    );
  }
}

@Module({ controllers: [EmployeesController] })
export class EmployeesModule {}
