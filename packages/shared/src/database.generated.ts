export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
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
      dish_sides: {
        Row: {
          created_at: string | null
          created_by: string | null
          dish_id: string
          id: string
          is_default: boolean
          side_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          dish_id: string
          id?: string
          is_default?: boolean
          side_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          dish_id?: string
          id?: string
          is_default?: boolean
          side_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dish_sides_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dish_sides_side_id_fkey"
            columns: ["side_id"]
            isOneToOne: false
            referencedRelation: "sides"
            referencedColumns: ["id"]
          },
        ]
      }
      dishes: {
        Row: {
          allows_extra_side: boolean
          archived_at: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          enabled: boolean
          id: string
          image_url: string | null
          max_standard_sides: number
          menu_day: boolean
          name: string
          price: number
          side_selection: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          allows_extra_side?: boolean
          archived_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          image_url?: string | null
          max_standard_sides?: number
          menu_day?: boolean
          name: string
          price: number
          side_selection?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allows_extra_side?: boolean
          archived_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          image_url?: string | null
          max_standard_sides?: number
          menu_day?: boolean
          name?: string
          price?: number
          side_selection?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      order_edit_history: {
        Row: {
          after: NonNullable<Json>
          before: NonNullable<Json>
          changed_by: string | null
          created_at: string
          id: number
          order_id: string
        }
        ComputedFields: never
        Insert: {
          after: NonNullable<Json>
          before: NonNullable<Json>
          changed_by?: string | null
          created_at?: string
          id?: never
          order_id: string
        }
        Update: {
          after?: NonNullable<Json>
          before?: NonNullable<Json>
          changed_by?: string | null
          created_at?: string
          id?: never
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_edit_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_item_sides: {
        Row: {
          created_at: string
          id: string
          kind: string
          order_item_id: string
          position: number
          side_id: string | null
          side_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          order_item_id: string
          position: number
          side_id?: string | null
          side_name: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          order_item_id?: string
          position?: number
          side_id?: string | null
          side_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_item_sides_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_sides_side_id_fkey"
            columns: ["side_id"]
            isOneToOne: false
            referencedRelation: "sides"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          created_by: string | null
          dish_id: string
          dish_name: string
          extra_side_id: string | null
          extra_side_name: string | null
          id: string
          order_id: string
          price: number
          quantity: number
          side_id_1: string | null
          side_id_2: string | null
          side_name_1: string | null
          side_name_2: string | null
          subtotal: number
          unit_price: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          dish_id: string
          dish_name: string
          extra_side_id?: string | null
          extra_side_name?: string | null
          id?: string
          order_id: string
          price: number
          quantity: number
          side_id_1?: string | null
          side_id_2?: string | null
          side_name_1?: string | null
          side_name_2?: string | null
          subtotal: number
          unit_price: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dish_id?: string
          dish_name?: string
          extra_side_id?: string | null
          extra_side_name?: string | null
          id?: string
          order_id?: string
          price?: number
          quantity?: number
          side_id_1?: string | null
          side_id_2?: string | null
          side_name_1?: string | null
          side_name_2?: string | null
          subtotal?: number
          unit_price?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_extra_side_id_fkey"
            columns: ["extra_side_id"]
            isOneToOne: false
            referencedRelation: "sides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_side_id_1_fkey"
            columns: ["side_id_1"]
            isOneToOne: false
            referencedRelation: "sides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_side_id_2_fkey"
            columns: ["side_id_2"]
            isOneToOne: false
            referencedRelation: "sides"
            referencedColumns: ["id"]
          },
        ]
      }
      order_payment_history: {
        Row: {
          changed_by: string | null
          created_at: string
          from_method: string | null
          from_status: string | null
          id: number
          order_id: string
          reason: string | null
          source: string
          to_method: string | null
          to_status: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          from_method?: string | null
          from_status?: string | null
          id?: never
          order_id: string
          reason?: string | null
          source?: string
          to_method?: string | null
          to_status: string
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          from_method?: string | null
          from_status?: string | null
          id?: never
          order_id?: string
          reason?: string | null
          source?: string
          to_method?: string | null
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_payment_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_status_history: {
        Row: {
          changed_by: string | null
          created_at: string
          from_status: string | null
          id: number
          order_id: string
          reason: string | null
          source: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          from_status?: string | null
          id?: never
          order_id: string
          reason?: string | null
          source?: string
          to_status: string
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          from_status?: string | null
          id?: never
          order_id?: string
          reason?: string | null
          source?: string
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_status_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          cancelled_at: string | null
          cancelled_by: string | null
          confirmed_by: string | null
          created_at: string | null
          created_by: string | null
          customer_lastname: string
          customer_name: string
          customer_phone_e164: string | null
          expires_at: string | null
          id: string
          idempotency_key: string | null
          last_status_changed_at: string | null
          last_status_changed_by: string | null
          notes: string | null
          order_channel: string
          order_number: number
          payment_method: string | null
          payment_status: string
          payment_updated_at: string | null
          payment_updated_by: string | null
          prepared_at: string | null
          prepared_by: string | null
          revision: number
          sale_completed_at: string | null
          sale_completed_by: string | null
          service_date: string
          source: string
          status: string
          total: number
          updated_at: string
          updated_by: string | null
          whatsapp_consent: boolean
          whatsapp_consent_at: string | null
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          created_by?: string | null
          customer_lastname: string
          customer_name: string
          customer_phone_e164?: string | null
          expires_at?: string | null
          id?: string
          idempotency_key?: string | null
          last_status_changed_at?: string | null
          last_status_changed_by?: string | null
          notes?: string | null
          order_channel?: string
          order_number?: number
          payment_method?: string | null
          payment_status?: string
          payment_updated_at?: string | null
          payment_updated_by?: string | null
          prepared_at?: string | null
          prepared_by?: string | null
          revision?: number
          sale_completed_at?: string | null
          sale_completed_by?: string | null
          service_date?: string
          source?: string
          status?: string
          total?: number
          updated_at?: string
          updated_by?: string | null
          whatsapp_consent?: boolean
          whatsapp_consent_at?: string | null
        }
        Update: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          created_by?: string | null
          customer_lastname?: string
          customer_name?: string
          customer_phone_e164?: string | null
          expires_at?: string | null
          id?: string
          idempotency_key?: string | null
          last_status_changed_at?: string | null
          last_status_changed_by?: string | null
          notes?: string | null
          order_channel?: string
          order_number?: number
          payment_method?: string | null
          payment_status?: string
          payment_updated_at?: string | null
          payment_updated_by?: string | null
          prepared_at?: string | null
          prepared_by?: string | null
          revision?: number
          sale_completed_at?: string | null
          sale_completed_by?: string | null
          service_date?: string
          source?: string
          status?: string
          total?: number
          updated_at?: string
          updated_by?: string | null
          whatsapp_consent?: boolean
          whatsapp_consent_at?: string | null
        }
        Relationships: []
      }
      sides: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          id: string
          is_available: boolean
          is_extra: boolean
          name: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_available?: boolean
          is_extra?: boolean
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_available?: boolean
          is_extra?: boolean
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      staff_members: {
        Row: {
          active: boolean
          created_at: string
          display_name: string
          role: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          display_name: string
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          display_name?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      assign_order: {
        Args: { p_order_id: string; p_user_id: string }
        Returns: Json
      }
      claim_order: { Args: { p_order_id: string }; Returns: Json }
      consume_public_reservation_rate_limit: {
        Args: { p_fingerprint: string; p_limit?: number }
        Returns: boolean
      }
      create_staff_order: {
        Args: {
          p_customer_lastname: string
          p_customer_name: string
          p_customer_phone_e164: string
          p_idempotency_key: string
          p_items: Json
          p_notes: string
          p_order_channel?: string
          p_paid?: boolean
          p_payment_method?: string
          p_whatsapp_consent: boolean
        }
        Returns: Json
      }
      create_web_reservation: {
        Args: {
          p_customer_lastname: string
          p_customer_name: string
          p_customer_phone_e164: string
          p_idempotency_key: string
          p_items: Json
          p_notes: string
          p_whatsapp_consent: boolean
        }
        Returns: Json
      }
      expire_pending_reservations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      release_order: { Args: { p_order_id: string }; Returns: Json }
      set_manual_payment_status: {
        Args: {
          p_expected_total?: number
          p_order_id: string
          p_payment_method?: string
          p_payment_status: string
        }
        Returns: Json
      }
      set_staff_role: {
        Args: { p_role: string; p_user_id: string }
        Returns: Json
      }
      staff_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          user_id: string
        }[]
      }
      transition_order_status: {
        Args: { p_new_status: string; p_order_id: string }
        Returns: Json
      }
      update_order: {
        Args: {
          p_customer_lastname: string
          p_customer_name: string
          p_customer_phone_e164: string
          p_items: Json
          p_notes: string
          p_order_id: string
          p_revision: number
        }
        Returns: Json
      }
    }
    Enums: {
      order_status: "EN_PREPARACION" | "LISTO" | "ENTREGADO"
      payment_status: "PENDIENTE" | "PAGADO"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
    Enums: {
      order_status: ["EN_PREPARACION", "LISTO", "ENTREGADO"],
      payment_status: ["PENDIENTE", "PAGADO"],
    },
  },
} as const
