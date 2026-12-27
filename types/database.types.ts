export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      team_members: {
        Row: {
          user_id: string
          name: string
          email: string
          whatsapp: string | null
          role: string
          account_id: string | null
          active: boolean
          last_link_at: string | null
          created_at: string
        }
        Insert: {
          user_id: string
          name: string
          email: string
          whatsapp?: string | null
          role: string
          account_id?: string | null
          active?: boolean
          last_link_at?: string | null
          created_at?: string
        }
        Update: {
          user_id?: string
          name?: string
          email?: string
          whatsapp?: string | null
          role?: string
          account_id?: string | null
          active?: boolean
          last_link_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      office_jobs: {
        Row: {
          id: string
          title: string
          account_id: string | null
          client_name: string
          client_email: string | null
          client_whatsapp: string | null
          shoot_date: string
          shoot_time: string | null
          location: string | null
          brief: string | null
          due_date: string | null
          camera_id: string | null
          editor_id: string | null
          requires_approval: boolean
          status: string
          requested_by: string | null
          client_editor_id: string | null
          folder_id: string | null
          raw_folder_id: string | null
          refs_folder_id: string | null
          finals_folder_id: string | null
          delivery_token: string
          delivered_at: string | null
          late_alert_on: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          title: string
          account_id?: string | null
          client_name: string
          client_email?: string | null
          client_whatsapp?: string | null
          shoot_date: string
          shoot_time?: string | null
          location?: string | null
          brief?: string | null
          due_date?: string | null
          camera_id?: string | null
          editor_id?: string | null
          requires_approval?: boolean
          status?: string
          requested_by?: string | null
          client_editor_id?: string | null
          folder_id?: string | null
          raw_folder_id?: string | null
          refs_folder_id?: string | null
          finals_folder_id?: string | null
          delivery_token: string
          delivered_at?: string | null
          late_alert_on?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          title?: string
          account_id?: string | null
          client_name?: string
          client_email?: string | null
          client_whatsapp?: string | null
          shoot_date?: string
          shoot_time?: string | null
          location?: string | null
          brief?: string | null
          due_date?: string | null
          camera_id?: string | null
          editor_id?: string | null
          requires_approval?: boolean
          status?: string
          requested_by?: string | null
          client_editor_id?: string | null
          folder_id?: string | null
          raw_folder_id?: string | null
          refs_folder_id?: string | null
          finals_folder_id?: string | null
          delivery_token?: string
          delivered_at?: string | null
          late_alert_on?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      office_files: {
        Row: {
          id: string
          job_id: string
          kind: string
          drive_file_id: string | null
          url: string | null
          name: string
          mime_type: string | null
          size_bytes: number | null
          uploaded_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          job_id: string
          kind: string
          drive_file_id?: string | null
          url?: string | null
          name: string
          mime_type?: string | null
          size_bytes?: number | null
          uploaded_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          job_id?: string
          kind?: string
          drive_file_id?: string | null
          url?: string | null
          name?: string
          mime_type?: string | null
          size_bytes?: number | null
          uploaded_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      office_events: {
        Row: {
          id: string
          job_id: string
          actor_id: string | null
          message: string
          created_at: string
        }
        Insert: {
          id?: string
          job_id: string
          actor_id?: string | null
          message: string
          created_at?: string
        }
        Update: {
          id?: string
          job_id?: string
          actor_id?: string | null
          message?: string
          created_at?: string
        }
        Relationships: []
      }
      mail_brands: {
        Row: {
          brevo_key_env: string
          created_at: string
          default_list_id: number | null
          example_html: string | null
          id: string
          name: string
          reply_to: string | null
          sender_email: string
          sender_name: string
          style_guide: string
          test_email: string | null
          updated_at: string
        }
        Insert: {
          brevo_key_env?: string
          created_at?: string
          default_list_id?: number | null
          example_html?: string | null
          id?: string
          name: string
          reply_to?: string | null
          sender_email: string
          sender_name: string
          style_guide?: string
          test_email?: string | null
          updated_at?: string
        }
        Update: {
          brevo_key_env?: string
          created_at?: string
          default_list_id?: number | null
          example_html?: string | null
          id?: string
          name?: string
          reply_to?: string | null
          sender_email?: string
          sender_name?: string
          style_guide?: string
          test_email?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      mail_drafts: {
        Row: {
          ai_cost_usd: number
          brand_id: string
          brevo_campaign_id: number | null
          created_at: string
          html: string | null
          id: string
          list_id: number | null
          messages: Json
          preview_text: string | null
          scheduled_at: string | null
          sent_at: string | null
          status: string
          subject: string | null
          title: string
          updated_at: string
        }
        Insert: {
          ai_cost_usd?: number
          brand_id: string
          brevo_campaign_id?: number | null
          created_at?: string
          html?: string | null
          id?: string
          list_id?: number | null
          messages?: Json
          preview_text?: string | null
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          subject?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          ai_cost_usd?: number
          brand_id?: string
          brevo_campaign_id?: number | null
          created_at?: string
          html?: string | null
          id?: string
          list_id?: number | null
          messages?: Json
          preview_text?: string | null
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          subject?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_drafts_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "mail_brands"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_accounts: {
        Row: {
          credit_days: number
          is_foreign: boolean
          legal_name: string | null
          manager_email: string | null
          manager_id: string | null
          manager_name: string | null
          manager_phone: string | null
          address: string | null
          contact_name: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          parent_id: string | null
          phone: string | null
          rnc: string | null
          status: string
          type: string
          updated_at: string
          website_url: string | null
          whatsapp: string | null
        }
        Insert: {
          credit_days?: number
          is_foreign?: boolean
          legal_name?: string | null
          manager_email?: string | null
          manager_id?: string | null
          manager_name?: string | null
          manager_phone?: string | null
          address?: string | null
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          parent_id?: string | null
          phone?: string | null
          rnc?: string | null
          status?: string
          type?: string
          updated_at?: string
          website_url?: string | null
          whatsapp?: string | null
        }
        Update: {
          credit_days?: number
          is_foreign?: boolean
          legal_name?: string | null
          manager_email?: string | null
          manager_id?: string | null
          manager_name?: string | null
          manager_phone?: string | null
          address?: string | null
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          parent_id?: string | null
          phone?: string | null
          rnc?: string | null
          status?: string
          type?: string
          updated_at?: string
          website_url?: string | null
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_accounts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          }
        ]
      }
      ledger_accounts: {
        Row: {
          id: string
          code: string
          name: string
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          code: string
          name: string
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          code?: string
          name?: string
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      billing_services: {
        Row: {
          id: string
          name: string
          price_dop: number | null
          price_usd: number | null
          taxable: boolean
          ledger_account_id: string
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          price_dop?: number | null
          price_usd?: number | null
          taxable?: boolean
          ledger_account_id: string
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          price_dop?: number | null
          price_usd?: number | null
          taxable?: boolean
          ledger_account_id?: string
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_services_ledger_account_id_fkey"
            columns: ["ledger_account_id"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["id"]
          }
        ]
      }
      client_prices: {
        Row: {
          account_id: string
          service_id: string
          price_dop: number | null
          price_usd: number | null
        }
        Insert: {
          account_id: string
          service_id: string
          price_dop?: number | null
          price_usd?: number | null
        }
        Update: {
          account_id?: string
          service_id?: string
          price_dop?: number | null
          price_usd?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "client_prices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_prices_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "billing_services"
            referencedColumns: ["id"]
          }
        ]
      }
      company_settings: {
        Row: {
          id: boolean
          legal_name: string
          rnc: string
          address: string
          phone: string
          email: string
          payment_info: string
          updated_at: string
        }
        Insert: {
          id?: boolean
          legal_name?: string
          rnc?: string
          address?: string
          phone?: string
          email?: string
          payment_info?: string
          updated_at?: string
        }
        Update: {
          id?: boolean
          legal_name?: string
          rnc?: string
          address?: string
          phone?: string
          email?: string
          payment_info?: string
          updated_at?: string
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          id: string
          name: string
          kind: string
          tax_id: string | null
          phone: string | null
          email: string | null
          address: string | null
          bank_info: string | null
          credit_days: number
          ledger_account_id: string | null
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          kind: string
          tax_id?: string | null
          phone?: string | null
          email?: string | null
          address?: string | null
          bank_info?: string | null
          credit_days?: number
          ledger_account_id?: string | null
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          kind?: string
          tax_id?: string | null
          phone?: string | null
          email?: string | null
          address?: string | null
          bank_info?: string | null
          credit_days?: number
          ledger_account_id?: string | null
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_ledger_account_id_fkey"
            columns: ["ledger_account_id"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["id"]
          }
        ]
      }
      dgii_reports: {
        Row: {
          period: string
          content: string
          sent_at: string
        }
        Insert: {
          period: string
          content: string
          sent_at?: string
        }
        Update: {
          period?: string
          content?: string
          sent_at?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          id: string
          number: string
          supplier_id: string
          supplier_name: string
          supplier_tax_id: string | null
          description: string
          ncf: string | null
          dgii_type: string
          ledger_account_id: string
          issue_date: string
          due_date: string
          currency: string
          exchange_rate: number
          services_amount: number
          goods_amount: number
          tax_amount: number
          tax_creditable: boolean
          selective_tax: number
          other_taxes: number
          tip: number
          total: number
          balance: number
          balance_dop: number
          modifies_id: string | null
          modified_ncf: string | null
          voided_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          number: string
          supplier_id: string
          supplier_name: string
          supplier_tax_id?: string | null
          description: string
          ncf?: string | null
          dgii_type: string
          ledger_account_id: string
          issue_date: string
          due_date: string
          currency: string
          exchange_rate: number
          services_amount: number
          goods_amount: number
          tax_amount: number
          tax_creditable: boolean
          selective_tax?: number
          other_taxes?: number
          tip?: number
          total: number
          balance: number
          balance_dop: number
          modifies_id?: string | null
          modified_ncf?: string | null
          voided_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          number?: string
          supplier_id?: string
          supplier_name?: string
          supplier_tax_id?: string | null
          description?: string
          ncf?: string | null
          dgii_type?: string
          ledger_account_id?: string
          issue_date?: string
          due_date?: string
          currency?: string
          exchange_rate?: number
          services_amount?: number
          goods_amount?: number
          tax_amount?: number
          tax_creditable?: boolean
          selective_tax?: number
          other_taxes?: number
          tip?: number
          total?: number
          balance?: number
          balance_dop?: number
          modifies_id?: string | null
          modified_ncf?: string | null
          voided_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_ledger_account_id_fkey"
            columns: ["ledger_account_id"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_modifies_id_fkey"
            columns: ["modifies_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          }
        ]
      }
      expense_payments: {
        Row: {
          id: string
          expense_id: string
          paid_on: string
          amount: number
          withheld_isr: number
          withheld_itbis: number
          isr_type: string | null
          method: string
          exchange_rate: number
          applied_dop: number
          source_account_id: string
          reference: string | null
          voided_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          expense_id: string
          paid_on: string
          amount: number
          withheld_isr?: number
          withheld_itbis?: number
          isr_type?: string | null
          method: string
          exchange_rate: number
          applied_dop: number
          source_account_id: string
          reference?: string | null
          voided_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          expense_id?: string
          paid_on?: string
          amount?: number
          withheld_isr?: number
          withheld_itbis?: number
          isr_type?: string | null
          method?: string
          exchange_rate?: number
          applied_dop?: number
          source_account_id?: string
          reference?: string | null
          voided_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_payments_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_payments_source_account_id_fkey"
            columns: ["source_account_id"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["id"]
          }
        ]
      }
      invoices: {
        Row: {
          id: string
          number: string | null
          status: string
          ecf_type: string
          ncf: string | null
          ncf_expires: string | null
          account_id: string | null
          quote_id: string | null
          client_name: string | null
          client_tax_id: string | null
          client_address: string | null
          currency: string
          exchange_rate: number
          issue_date: string
          credit_days: number
          due_date: string | null
          subtotal: number
          discount: number
          tax_amount: number
          total: number
          balance: number
          balance_dop: number
          notes: string | null
          modifies_id: string | null
          reason: string | null
          token: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          number?: string | null
          status?: string
          ecf_type: string
          ncf?: string | null
          ncf_expires?: string | null
          account_id?: string | null
          quote_id?: string | null
          client_name?: string | null
          client_tax_id?: string | null
          client_address?: string | null
          currency: string
          exchange_rate?: number
          issue_date: string
          credit_days?: number
          due_date?: string | null
          subtotal?: number
          discount?: number
          tax_amount?: number
          total?: number
          balance?: number
          balance_dop?: number
          notes?: string | null
          modifies_id?: string | null
          reason?: string | null
          token?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          number?: string | null
          status?: string
          ecf_type?: string
          ncf?: string | null
          ncf_expires?: string | null
          account_id?: string | null
          quote_id?: string | null
          client_name?: string | null
          client_tax_id?: string | null
          client_address?: string | null
          currency?: string
          exchange_rate?: number
          issue_date?: string
          credit_days?: number
          due_date?: string | null
          subtotal?: number
          discount?: number
          tax_amount?: number
          total?: number
          balance?: number
          balance_dop?: number
          notes?: string | null
          modifies_id?: string | null
          reason?: string | null
          token?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "crm_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_modifies_id_fkey"
            columns: ["modifies_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          }
        ]
      }
      invoice_lines: {
        Row: {
          id: string
          invoice_id: string
          position: number
          service_id: string | null
          ledger_account_id: string
          description: string
          quantity: number
          unit_price: number
          taxable: boolean
          line_total: number
        }
        Insert: {
          id?: string
          invoice_id: string
          position: number
          service_id?: string | null
          ledger_account_id: string
          description: string
          quantity: number
          unit_price: number
          taxable: boolean
          line_total: number
        }
        Update: {
          id?: string
          invoice_id?: string
          position?: number
          service_id?: string | null
          ledger_account_id?: string
          description?: string
          quantity?: number
          unit_price?: number
          taxable?: boolean
          line_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_lines_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "billing_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_lines_ledger_account_id_fkey"
            columns: ["ledger_account_id"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["id"]
          }
        ]
      }
      invoice_payments: {
        Row: {
          id: string
          invoice_id: string
          paid_on: string
          amount: number
          withheld_isr: number
          withheld_itbis: number
          exchange_rate: number
          applied_dop: number
          deposit_account_id: string
          reference: string | null
          voided_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          invoice_id: string
          paid_on: string
          amount: number
          withheld_isr?: number
          withheld_itbis?: number
          exchange_rate: number
          applied_dop: number
          deposit_account_id: string
          reference?: string | null
          voided_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          invoice_id?: string
          paid_on?: string
          amount?: number
          withheld_isr?: number
          withheld_itbis?: number
          exchange_rate?: number
          applied_dop?: number
          deposit_account_id?: string
          reference?: string | null
          voided_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_payments_deposit_account_id_fkey"
            columns: ["deposit_account_id"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["id"]
          }
        ]
      }
      journal_entries: {
        Row: {
          id: string
          entry_date: string
          memo: string
          invoice_id: string | null
          payment_id: string | null
          expense_id: string | null
          expense_payment_id: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          entry_date: string
          memo: string
          invoice_id?: string | null
          payment_id?: string | null
          expense_id?: string | null
          expense_payment_id?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          entry_date?: string
          memo?: string
          invoice_id?: string | null
          payment_id?: string | null
          expense_id?: string | null
          expense_payment_id?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "invoice_payments"
            referencedColumns: ["id"]
          }
        ]
      }
      journal_lines: {
        Row: {
          id: number
          entry_id: string
          ledger_account_id: string
          debit: number
          credit: number
        }
        Insert: {
          id?: number
          entry_id: string
          ledger_account_id: string
          debit?: number
          credit?: number
        }
        Update: {
          id?: number
          entry_id?: string
          ledger_account_id?: string
          debit?: number
          credit?: number
        }
        Relationships: [
          {
            foreignKeyName: "journal_lines_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_ledger_account_id_fkey"
            columns: ["ledger_account_id"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["id"]
          }
        ]
      }
      crm_projects: {
        Row: {
          account_id: string
          budget_amount: number | null
          created_at: string
          currency: string
          description: string | null
          due_date: string | null
          id: string
          notes: string | null
          service_id: string | null
          start_date: string | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          account_id: string
          budget_amount?: number | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          notes?: string | null
          service_id?: string | null
          start_date?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          budget_amount?: number | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          notes?: string | null
          service_id?: string | null
          start_date?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_projects_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_projects_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          }
        ]
      }
      crm_quote_items: {
        Row: {
          created_at: string
          description: string
          id: string
          line_total: number
          order_index: number
          quantity: number
          quote_id: string
          service_id: string | null
          unit_price: number
        }
        Insert: {
          created_at?: string
          description: string
          id?: string
          line_total?: number
          order_index?: number
          quantity?: number
          quote_id: string
          service_id?: string | null
          unit_price?: number
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          line_total?: number
          order_index?: number
          quantity?: number
          quote_id?: string
          service_id?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_quote_items_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "crm_quotes"
            referencedColumns: ["id"]
          }
        ]
      }
      crm_quotes: {
        Row: {
          accepted_at: string | null
          account_id: string | null
          client_email: string | null
          client_name: string | null
          created_at: string
          currency: string
          discount: number
          id: string
          notes: string | null
          project_id: string | null
          quote_number: string
          rejected_at: string | null
          sent_at: string | null
          status: string
          subtotal: number
          tax_amount: number
          tax_enabled: boolean
          tax_rate: number
          terms: string | null
          title: string
          token: string
          total: number
          updated_at: string
          valid_until: string | null
        }
        Insert: {
          accepted_at?: string | null
          account_id?: string | null
          client_email?: string | null
          client_name?: string | null
          created_at?: string
          currency?: string
          discount?: number
          id?: string
          notes?: string | null
          project_id?: string | null
          quote_number?: string
          rejected_at?: string | null
          sent_at?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number
          tax_enabled?: boolean
          tax_rate?: number
          terms?: string | null
          title: string
          token: string
          total?: number
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          accepted_at?: string | null
          account_id?: string | null
          client_email?: string | null
          client_name?: string | null
          created_at?: string
          currency?: string
          discount?: number
          id?: string
          notes?: string | null
          project_id?: string | null
          quote_number?: string
          rejected_at?: string | null
          sent_at?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number
          tax_enabled?: boolean
          tax_rate?: number
          terms?: string | null
          title?: string
          token?: string
          total?: number
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_quotes_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_quotes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "crm_projects"
            referencedColumns: ["id"]
          }
        ]
      }
      galleries: {
        Row: {
          allow_downloads: boolean
          client_email: string | null
          client_id: string | null
          client_name: string | null
          cover_photo_id: string | null
          created_at: string
          delivery_format: string
          drive_folder_id: string | null
          drive_folder_name: string | null
          expires_at: string | null
          id: string
          last_synced_at: string | null
          password_hash: string | null
          project_id: string | null
          selection_limit: number | null
          status: string
          title: string
          token: string
          type: string
          updated_at: string
          visibility: string
        }
        Insert: {
          allow_downloads?: boolean
          client_email?: string | null
          client_id?: string | null
          client_name?: string | null
          cover_photo_id?: string | null
          created_at?: string
          delivery_format?: string
          drive_folder_id?: string | null
          drive_folder_name?: string | null
          expires_at?: string | null
          id?: string
          last_synced_at?: string | null
          password_hash?: string | null
          project_id?: string | null
          selection_limit?: number | null
          status?: string
          title: string
          token: string
          type?: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          allow_downloads?: boolean
          client_email?: string | null
          client_id?: string | null
          client_name?: string | null
          cover_photo_id?: string | null
          created_at?: string
          delivery_format?: string
          drive_folder_id?: string | null
          drive_folder_name?: string | null
          expires_at?: string | null
          id?: string
          last_synced_at?: string | null
          password_hash?: string | null
          project_id?: string | null
          selection_limit?: number | null
          status?: string
          title?: string
          token?: string
          type?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "galleries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "crm_projects"
            referencedColumns: ["id"]
          }
        ]
      }
      gallery_photos: {
        Row: {
          created_at: string
          drive_file_id: string
          filename: string
          gallery_id: string
          height: number | null
          id: string
          mime_type: string | null
          order_index: number
          size_bytes: number | null
          thumbnail_url: string | null
          width: number | null
        }
        Insert: {
          created_at?: string
          drive_file_id: string
          filename: string
          gallery_id: string
          height?: number | null
          id?: string
          mime_type?: string | null
          order_index?: number
          size_bytes?: number | null
          thumbnail_url?: string | null
          width?: number | null
        }
        Update: {
          created_at?: string
          drive_file_id?: string
          filename?: string
          gallery_id?: string
          height?: number | null
          id?: string
          mime_type?: string | null
          order_index?: number
          size_bytes?: number | null
          thumbnail_url?: string | null
          width?: number | null
        }
        Relationships: []
      }
      gallery_selection_items: {
        Row: {
          created_at: string
          filename: string
          gallery_photo_id: string
          id: string
          submission_id: string
        }
        Insert: {
          created_at?: string
          filename: string
          gallery_photo_id: string
          id?: string
          submission_id: string
        }
        Update: {
          created_at?: string
          filename?: string
          gallery_photo_id?: string
          id?: string
          submission_id?: string
        }
        Relationships: []
      }
      gallery_submissions: {
        Row: {
          client_email: string | null
          client_name: string | null
          gallery_id: string
          id: string
          note: string | null
          selected_count: number
          submitted_at: string
        }
        Insert: {
          client_email?: string | null
          client_name?: string | null
          gallery_id: string
          id?: string
          note?: string | null
          selected_count?: number
          submitted_at?: string
        }
        Update: {
          client_email?: string | null
          client_name?: string | null
          gallery_id?: string
          id?: string
          note?: string | null
          selected_count?: number
          submitted_at?: string
        }
        Relationships: []
      }
      google_tokens: {
        Row: {
          access_token: string | null
          created_at: string
          expiry: string | null
          google_email: string | null
          id: string
          refresh_token: string
          scope: string | null
          singleton: boolean
          token_type: string | null
          updated_at: string
        }
        Insert: {
          access_token?: string | null
          created_at?: string
          expiry?: string | null
          google_email?: string | null
          id?: string
          refresh_token: string
          scope?: string | null
          singleton?: boolean
          token_type?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          created_at?: string
          expiry?: string | null
          google_email?: string | null
          id?: string
          refresh_token?: string
          scope?: string | null
          singleton?: boolean
          token_type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      clients: {
        Row: {
          created_at: string
          id: string
          logo_path: string | null
          name: string
          order_index: number
          published: boolean
          updated_at: string
          website_url: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          logo_path?: string | null
          name: string
          order_index?: number
          published?: boolean
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          logo_path?: string | null
          name?: string
          order_index?: number
          published?: boolean
          updated_at?: string
          website_url?: string | null
        }
        Relationships: []
      }
      contact_submissions: {
        Row: {
          budget_range: string | null
          created_at: string
          email: string
          email_sent: boolean
          id: string
          message: string
          name: string
          phone: string | null
          service_interest: string | null
          status: string
        }
        Insert: {
          budget_range?: string | null
          created_at?: string
          email: string
          email_sent?: boolean
          id?: string
          message: string
          name: string
          phone?: string | null
          service_interest?: string | null
          status?: string
        }
        Update: {
          budget_range?: string | null
          created_at?: string
          email?: string
          email_sent?: boolean
          id?: string
          message?: string
          name?: string
          phone?: string | null
          service_interest?: string | null
          status?: string
        }
        Relationships: []
      }
      portfolio_items: {
        Row: {
          category: string | null
          created_at: string
          description: string | null
          duration_seconds: number | null
          external_id: string | null
          external_url: string | null
          height: number | null
          id: string
          is_featured: boolean
          is_placeholder: boolean
          media_type: string
          order_index: number
          provider: string
          published: boolean
          service_id: string | null
          show_caption: boolean
          slug: string | null
          storage_path: string | null
          tags: string[]
          thumbnail_path: string | null
          title: string
          updated_at: string
          width: number | null
        }
        Insert: {
          category?: string | null
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          external_id?: string | null
          external_url?: string | null
          height?: number | null
          id?: string
          is_featured?: boolean
          is_placeholder?: boolean
          media_type: string
          order_index?: number
          provider?: string
          published?: boolean
          service_id?: string | null
          show_caption?: boolean
          slug?: string | null
          storage_path?: string | null
          tags?: string[]
          thumbnail_path?: string | null
          title: string
          updated_at?: string
          width?: number | null
        }
        Update: {
          category?: string | null
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          external_id?: string | null
          external_url?: string | null
          height?: number | null
          id?: string
          is_featured?: boolean
          is_placeholder?: boolean
          media_type?: string
          order_index?: number
          provider?: string
          published?: boolean
          service_id?: string | null
          show_caption?: boolean
          slug?: string | null
          storage_path?: string | null
          tags?: string[]
          thumbnail_path?: string | null
          title?: string
          updated_at?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "portfolio_items_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          created_at: string
          description: string
          icon: string | null
          id: string
          is_addon: boolean
          order_index: number
          published: boolean
          slug: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string
          icon?: string | null
          id?: string
          is_addon?: boolean
          order_index?: number
          published?: boolean
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          icon?: string | null
          id?: string
          is_addon?: boolean
          order_index?: number
          published?: boolean
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      site_content: {
        Row: {
          address: string | null
          bio_body: string
          bio_heading: string
          bio_image_path: string | null
          brand_name: string
          contact_email: string | null
          contact_phone: string | null
          contact_whatsapp: string | null
          founder_name: string
          hero_cta_label: string
          hero_subtitle: string
          hero_title: string
          id: number
          logo_path: string | null
          meta_description: string
          meta_title: string
          og_image_path: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          bio_body?: string
          bio_heading?: string
          bio_image_path?: string | null
          brand_name?: string
          contact_email?: string | null
          contact_phone?: string | null
          contact_whatsapp?: string | null
          founder_name?: string
          hero_cta_label?: string
          hero_subtitle?: string
          hero_title?: string
          id?: number
          logo_path?: string | null
          meta_description?: string
          meta_title?: string
          og_image_path?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          bio_body?: string
          bio_heading?: string
          bio_image_path?: string | null
          brand_name?: string
          contact_email?: string | null
          contact_phone?: string | null
          contact_whatsapp?: string | null
          founder_name?: string
          hero_cta_label?: string
          hero_subtitle?: string
          hero_title?: string
          id?: number
          logo_path?: string | null
          meta_description?: string
          meta_title?: string
          og_image_path?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      site_theme: {
        Row: {
          accent: string
          accent_foreground: string
          background: string
          border: string
          foreground: string
          id: number
          input: string
          muted: string
          muted_foreground: string
          primary: string
          primary_foreground: string
          radius: number
          ring: string
          secondary: string
          secondary_foreground: string
          updated_at: string
        }
        Insert: {
          accent?: string
          accent_foreground?: string
          background?: string
          border?: string
          foreground?: string
          id?: number
          input?: string
          muted?: string
          muted_foreground?: string
          primary?: string
          primary_foreground?: string
          radius?: number
          ring?: string
          secondary?: string
          secondary_foreground?: string
          updated_at?: string
        }
        Update: {
          accent?: string
          accent_foreground?: string
          background?: string
          border?: string
          foreground?: string
          id?: number
          input?: string
          muted?: string
          muted_foreground?: string
          primary?: string
          primary_foreground?: string
          radius?: number
          ring?: string
          secondary?: string
          secondary_foreground?: string
          updated_at?: string
        }
        Relationships: []
      }
      social_links: {
        Row: {
          created_at: string
          id: string
          order_index: number
          platform: string
          url: string
          visible: boolean
        }
        Insert: {
          created_at?: string
          id?: string
          order_index?: number
          platform: string
          url?: string
          visible?: boolean
        }
        Update: {
          created_at?: string
          id?: string
          order_index?: number
          platform?: string
          url?: string
          visible?: boolean
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      report_606: { Args: { p_month: string }; Returns: Json }
      set_modified_ncf: { Args: { p_id: string; p_ncf: string }; Returns: undefined }
      add_expense: { Args: { p: Json; p_payment: Json | null }; Returns: string }
      pay_expense: { Args: { p_expense: string; p: Json }; Returns: undefined }
      credit_expense: { Args: { p_expense: string; p_ncf: string; p_date: string; p_net: number; p_tax: number }; Returns: string }
      void_expense_payment: { Args: { p_id: string }; Returns: undefined }
      void_expense: { Args: { p_id: string }; Returns: undefined }
      add_movement: { Args: { p_date: string; p_from: string; p_to: string; p_amount: number; p_memo: string }; Returns: undefined }
      save_invoice: { Args: { p_id: string | null; p: Json }; Returns: string }
      issue_invoice: { Args: { p_id: string }; Returns: undefined }
      credit_invoice: { Args: { p_invoice: string; p_net: number | null; p_reason: string }; Returns: string }
      add_invoice_payment: { Args: { p_invoice: string; p: Json }; Returns: undefined }
      void_invoice_payment: { Args: { p_id: string }; Returns: undefined }
      set_invoice_ncf: { Args: { p_id: string; p_ncf: string; p_expires: string | null }; Returns: undefined }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

