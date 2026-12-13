// Auto-generated from live Supabase introspection (2026-12-06T18:08:15.356Z)
// Project: https://qmmdnvicntoeuqgtsajp.supabase.co

export interface Database {
  public: {
    Tables: {
      activity_logs: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          action: string;
          details: Record<string, unknown>;
          employee_id: string;
        };
      };
      audit_approvals: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          decision: string;
          notes: string | null;
          session_id: string;
          employee_id: string;
        };
      };
      audit_assignments: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          session_id: string;
          employee_id: string;
        };
      };
      audit_counts: {
        Row: {
          id: string;
          tenant_id: string;
          location_id: string;
          variant_id: string;
          expected: number;
          counted: number;
          status: string;
          session_id: string | null;
        };
      };
      audit_sessions: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          status: string;
          blind: boolean;
          location_id: string;
        };
      };
      barcodes: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          barcode: string;
          variant_id: string;
        };
      };
      brands: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
          details: Record<string, unknown>;
        };
      };
      cash_movements: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          delta_minor: number;
          reason: string;
          session_id: string;
        };
      };
      cash_sessions: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          opening_minor: number;
          closed_at: string | null;
          register_id: string;
          employee_id: string;
        };
      };
      categories: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
          details: Record<string, unknown>;
        };
      };
      companies: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
          gstin: string | null;
        };
      };
      coupon_redemptions: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          coupon_id: string;
          invoice_id: string;
        };
      };
      coupons: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          code: string;
          active: boolean | null;
          offer_id: string;
        };
      };
      credit_notes: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          amount_minor: number;
          return_id: string;
        };
      };
      customers: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
          details: Record<string, unknown>;
        };
      };
      day_closings: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          counted_minor: number;
          expected_minor: number;
          session_id: string;
        };
      };
      devices: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          device_key: string;
          active: boolean;
          register_id: string;
        };
      };
      discounts: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
          rules: Record<string, unknown>;
          starts_at: string | null;
          ends_at: string | null;
          active: boolean;
        };
      };
      document_sequences: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          document_type: string;
          next_value: number;
          register_id: string;
        };
      };
      employee_locations: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          employee_id: string;
          location_id: string;
        };
      };
      employee_logs: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          action: string;
          details: Record<string, unknown>;
          employee_id: string;
        };
      };
      employee_roles: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          employee_id: string;
          role_id: string;
        };
      };
      employees: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          user_id: string | null;
          employee_code: string;
          name: string;
          active: boolean;
        };
      };
      exchanges: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          status: string;
          return_id: string;
          new_invoice_id: string;
        };
      };
      gift_vouchers: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          code_hash: string;
          balance_minor: number;
        };
      };
      goods_receipts: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          document_no: string;
          status: string;
          purchase_order_id: string;
          location_id: string;
        };
      };
      goods_receipts_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          unit_cost_minor: number;
          document_id: string;
          variant_id: string;
        };
      };
      held_bills: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          payload: Record<string, unknown>;
          location_id: string;
        };
      };
      locations: {
        Row: {
          id: string;
          tenant_id: string;
          name: string;
          kind: string;
        };
      };
      loyalty_transactions: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          points_delta: number;
          customer_id: string;
        };
      };
      offers: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
          rules: Record<string, unknown>;
          starts_at: string | null;
          ends_at: string | null;
          active: boolean;
        };
      };
      payment_disputes: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          amount_minor: number;
          status: string;
          transaction_id: string;
        };
      };
      payment_orders: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          amount_minor: number;
          status: string;
          method: string;
          idempotency_key: string;
          invoice_id: string;
        };
      };
      payment_providers: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          code: string;
          mock_mode: boolean;
        };
      };
      payment_reconciliations: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          amount_minor: number;
          status: string;
          transaction_id: string;
        };
      };
      payment_refunds: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          amount_minor: number;
          status: string;
          transaction_id: string;
        };
      };
      payment_settlements: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          amount_minor: number;
          status: string;
          settlement_ref: string;
          provider_id: string;
        };
      };
      payment_terminals: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          terminal_ref: string;
          provider_id: string;
          register_id: string;
        };
      };
      payment_transactions: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          amount_minor: number;
          status: string;
          external_ref: string;
          verified_at: string | null;
          order_id: string;
          provider_id: string;
        };
      };
      payment_webhooks: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          event_ref: string;
          payload: Record<string, unknown>;
          verified: boolean;
          provider_id: string;
        };
      };
      permissions: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          code: string;
        };
      };
      platform_admins: {
        Row: {
          user_id: string;
          created_at: string;
        };
      };
      price_list_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          price_minor: number;
          price_list_id: string;
          variant_id: string;
        };
      };
      price_lists: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
          active: boolean | null;
        };
      };
      product_batches: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          batch_code: string;
          expiry_date: string | null;
          variant_id: string;
        };
      };
      product_variants: {
        Row: {
          id: string;
          tenant_id: string;
          product_id: string;
          sku: string;
          attributes: Record<string, unknown>;
          selling_price: number;
        };
      };
      products: {
        Row: {
          id: string;
          tenant_id: string;
          name: string;
          hsn: string | null;
          active: boolean;
          category_id: string | null;
          brand_id: string | null;
          unit_id: string | null;
          tax_rate_id: string | null;
        };
      };
      purchase_orders: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          document_no: string;
          status: string;
          supplier_id: string;
          location_id: string;
        };
      };
      purchase_orders_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          unit_cost_minor: number;
          document_id: string;
          variant_id: string;
        };
      };
      purchase_returns: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          document_no: string;
          status: string;
          supplier_id: string;
          location_id: string;
        };
      };
      purchase_returns_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          unit_cost_minor: number;
          document_id: string;
          variant_id: string;
        };
      };
      registers: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          code: string;
          location_id: string;
        };
      };
      role_permissions: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          role_id: string;
          permission_id: string;
        };
      };
      roles: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
        };
      };
      sales_invoice_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          unit_price_minor: number;
          discount_minor: number;
          tax_minor: number;
          invoice_id: string;
          variant_id: string;
        };
      };
      sales_invoices: {
        Row: {
          id: string;
          tenant_id: string;
          location_id: string;
          total_minor: number;
          created_at: string;
          status: string;
          invoice_no: string | null;
          customer_id: string | null;
        };
      };
      sales_payments: {
        Row: {
          id: string;
          tenant_id: string;
          invoice_id: string;
          method: string;
          provider: string | null;
          amount_minor: number;
          status: string;
        };
      };
      sales_return_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          amount_minor: number;
          return_id: string;
          invoice_item_id: string;
        };
      };
      sales_returns: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          document_no: string;
          status: string;
          invoice_id: string;
        };
      };
      serial_numbers: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          serial: string;
          variant_id: string;
        };
      };
      settings: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          key: string;
          value: Record<string, unknown>;
        };
      };
      stock_adjustments: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          document_no: string;
          status: string;
          location_id: string;
        };
      };
      stock_adjustments_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          unit_cost_minor: number;
          document_id: string;
          variant_id: string;
        };
      };
      stock_balances: {
        Row: {
          tenant_id: string;
          location_id: string;
          variant_id: string;
          quantity: number;
        };
      };
      stock_inward: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          document_no: string;
          status: string;
          location_id: string;
        };
      };
      stock_inward_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          unit_cost_minor: number;
          document_id: string;
          variant_id: string;
        };
      };
      stock_movements: {
        Row: {
          id: string;
          tenant_id: string;
          location_id: string;
          variant_id: string;
          quantity_delta: number;
          event_key: string;
          reason: string;
          created_at: string;
        };
      };
      stock_outward: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          document_no: string;
          status: string;
          location_id: string;
        };
      };
      stock_outward_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          unit_cost_minor: number;
          document_id: string;
          variant_id: string;
        };
      };
      stock_reservations: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          expires_at: string | null;
          location_id: string;
          variant_id: string;
        };
      };
      stock_transfers: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          document_no: string;
          status: string;
          source_id: string;
          destination_id: string;
        };
      };
      stock_transfers_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          unit_cost_minor: number;
          document_id: string;
          variant_id: string;
        };
      };
      store_credit_ledger: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          delta_minor: number;
          customer_id: string;
        };
      };
      stores: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          code: string;
          location_id: string;
          company_id: string;
        };
      };
      subscriptions: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          plan: string;
          status: string;
          expires_at: string | null;
        };
      };
      suppliers: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
          details: Record<string, unknown>;
        };
      };
      sync_checkpoints: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          cursor_value: string;
          device_id: string;
        };
      };
      sync_conflicts: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          details: Record<string, unknown>;
          status: string;
          event_id: string;
        };
      };
      sync_events: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          event_key: string;
          payload: Record<string, unknown>;
          status: string;
          device_id: string;
        };
      };
      tax_rates: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
          rate: number;
        };
      };
      tenant_members: {
        Row: {
          tenant_id: string;
          user_id: string;
          role: string;
        };
      };
      tenant_payment_configs: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          secret_reference: string | null;
          enabled: boolean;
          provider_id: string;
        };
      };
      tenants: {
        Row: {
          id: string;
          name: string;
          created_at: string;
        };
      };
      transfer_receipt_items: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          quantity: number;
          receipt_id: string;
          variant_id: string;
        };
      };
      transfer_receipts: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          document_no: string;
          status: string;
          transfer_id: string;
        };
      };
      units: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          name: string;
          details: Record<string, unknown>;
        };
      };
      warehouses: {
        Row: {
          id: string;
          tenant_id: string;
          created_at: string;
          code: string;
          location_id: string;
          company_id: string;
        };
      };
    };
    Views: {
      report_stock: {
        Row: {
          tenant_id: string | null;
          location_id: string | null;
          variant_id: string | null;
          quantity: number | null;
        };
      };
      report_sales: {
        Row: {
          tenant_id: string | null;
          location_id: string | null;
          day: string | null;
          invoices: number | null;
          total_minor: number | null;
        };
      };
      report_audit: {
        Row: {
          tenant_id: string | null;
          location_id: string | null;
          variant_id: string | null;
          expected: number | null;
          counted: number | null;
          variance: number | null;
        };
      };
    };
  };
}
