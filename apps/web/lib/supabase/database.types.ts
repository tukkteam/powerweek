export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      assistant_requests: {
        Row: {
          created_at: string;
          id: number;
          latency_ms: number | null;
          model: string | null;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          latency_ms?: number | null;
          model?: string | null;
          status: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          latency_ms?: number | null;
          model?: string | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      assistant_turns: {
        Row: {
          created_at: string;
          id: string;
          payload: NonNullable<Json>;
          thread_id: string;
          undone: boolean;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id: string;
          payload: NonNullable<Json>;
          thread_id: string;
          undone?: boolean;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          payload?: NonNullable<Json>;
          thread_id?: string;
          undone?: boolean;
          user_id?: string;
        };
        Relationships: [];
      };
      completions: {
        Row: {
          created_at: string;
          item_id: string;
          on_date: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          item_id: string;
          on_date: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          item_id?: string;
          on_date?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      entries: {
        Row: {
          key: string;
          module: string;
          on_date: string;
          updated_at: string;
          user_id: string;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          module: string;
          on_date: string;
          updated_at?: string;
          user_id?: string;
          value: NonNullable<Json>;
        };
        Update: {
          key?: string;
          module?: string;
          on_date?: string;
          updated_at?: string;
          user_id?: string;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      meal_picks: {
        Row: {
          on_date: string;
          option_id: string;
          slot: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          on_date: string;
          option_id: string;
          slot: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          on_date?: string;
          option_id?: string;
          slot?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      plan_revisions: {
        Row: {
          changes: Json | null;
          created_at: string;
          doc: NonNullable<Json>;
          id: number;
          input: string | null;
          operations: Json | null;
          source: string;
          user_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          changes?: Json | null;
          created_at?: string;
          doc: NonNullable<Json>;
          id?: never;
          input?: string | null;
          operations?: Json | null;
          source: string;
          user_id: string;
          version: number;
        };
        Update: {
          changes?: Json | null;
          created_at?: string;
          doc?: NonNullable<Json>;
          id?: never;
          input?: string | null;
          operations?: Json | null;
          source?: string;
          user_id?: string;
          version?: number;
        };
        Relationships: [];
      };
      plans: {
        Row: {
          doc: NonNullable<Json>;
          updated_at: string;
          user_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          doc?: NonNullable<Json>;
          updated_at?: string;
          user_id: string;
          version?: number;
        };
        Update: {
          doc?: NonNullable<Json>;
          updated_at?: string;
          user_id?: string;
          version?: number;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string | null;
          id: string;
          locale: string;
          time_zone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name?: string | null;
          id: string;
          locale?: string;
          time_zone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          id?: string;
          locale?: string;
          time_zone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      commit_assistant_turn: {
        Args: { p_entries: Json; p_id: string; p_payload: Json; p_plan?: Json; p_thread: string };
        Returns: string;
      };
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      empty_plan_doc: { Args: Record<PropertyKey, never>; Returns: Json };
      my_plan: {
        Args: Record<PropertyKey, never>;
        Returns: {
          doc: Json;
          updated_at: string;
          version: number;
        }[];
      };
      plan_doc_is_valid: { Args: { doc: Json }; Returns: boolean };
      plan_doc_version: { Args: { doc: Json }; Returns: number };
      save_plan: {
        Args: {
          p_changes?: Json;
          p_doc: Json;
          p_expected_version: number;
          p_input?: string;
          p_operations?: Json;
          p_source: string;
        };
        Returns: number;
      };
      undo_assistant_turn: { Args: { p_id: string; p_version: number }; Returns: number };
      undo_plan: { Args: { p_version: number }; Returns: number };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
