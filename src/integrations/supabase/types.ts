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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      character_animation_jobs: {
        Row: {
          completed_at: string | null
          created_at: string
          error: string | null
          id: string
          image_path: string
          output_url: string | null
          owner_id: string
          prediction_id: string | null
          prompt: string
          request_id: string
          settings: NonNullable<Json>
          signed_input_url: string | null
          state: string
          updated_at: string
          video_path: string | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          error?: string | null
          id?: string
          image_path: string
          output_url?: string | null
          owner_id: string
          prediction_id?: string | null
          prompt: string
          request_id: string
          settings?: NonNullable<Json>
          signed_input_url?: string | null
          state?: string
          updated_at?: string
          video_path?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error?: string | null
          id?: string
          image_path?: string
          output_url?: string | null
          owner_id?: string
          prediction_id?: string | null
          prompt?: string
          request_id?: string
          settings?: NonNullable<Json>
          signed_input_url?: string | null
          state?: string
          updated_at?: string
          video_path?: string | null
        }
        Relationships: []
      }
      character_film_shots: {
        Row: {
          action: string
          animation_id: string | null
          board_end_path: string | null
          board_start_path: string | null
          chapter: number
          correction_attempts: number
          direction: Json | null
          duration: number
          error: string | null
          film_id: string
          frame_check: Json | null
          frame_job_id: string | null
          frame_path: string | null
          id: string
          image_path: string
          index: number
          line: string
          owner_id: string
          poll_after: number | null
          poll_failures: number
          purpose: string
          render_ms: number | null
          request_id: string
          started_ms: number | null
          state: string
          transition: string
          video_path: string | null
          visual: string
        }
        ComputedFields: never
        Insert: {
          action: string
          animation_id?: string | null
          board_end_path?: string | null
          board_start_path?: string | null
          chapter: number
          correction_attempts?: number
          direction?: Json | null
          duration: number
          error?: string | null
          film_id: string
          frame_check?: Json | null
          frame_job_id?: string | null
          frame_path?: string | null
          id?: string
          image_path: string
          index: number
          line: string
          owner_id: string
          poll_after?: number | null
          poll_failures?: number
          purpose: string
          render_ms?: number | null
          request_id?: string
          started_ms?: number | null
          state?: string
          transition: string
          video_path?: string | null
          visual: string
        }
        Update: {
          action?: string
          animation_id?: string | null
          board_end_path?: string | null
          board_start_path?: string | null
          chapter?: number
          correction_attempts?: number
          direction?: Json | null
          duration?: number
          error?: string | null
          film_id?: string
          frame_check?: Json | null
          frame_job_id?: string | null
          frame_path?: string | null
          id?: string
          image_path?: string
          index?: number
          line?: string
          owner_id?: string
          poll_after?: number | null
          poll_failures?: number
          purpose?: string
          render_ms?: number | null
          request_id?: string
          started_ms?: number | null
          state?: string
          transition?: string
          video_path?: string | null
          visual?: string
        }
        Relationships: [
          {
            foreignKeyName: "character_film_shots_film_id_fkey"
            columns: ["film_id"]
            isOneToOne: false
            referencedRelation: "character_films"
            referencedColumns: ["id"]
          },
        ]
      }
      character_film_takes: {
        Row: {
          action: string
          animation_id: string | null
          created_at: string
          error: string | null
          film_id: string
          id: string
          motion_prompt: string | null
          narration: Json | null
          owner_id: string
          request_id: string
          shot_id: string
          state: string
          updated_at: string
          video_path: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          animation_id?: string | null
          created_at?: string
          error?: string | null
          film_id: string
          id?: string
          motion_prompt?: string | null
          narration?: Json | null
          owner_id: string
          request_id: string
          shot_id: string
          state?: string
          updated_at?: string
          video_path?: string | null
        }
        Update: {
          action?: string
          animation_id?: string | null
          created_at?: string
          error?: string | null
          film_id?: string
          id?: string
          motion_prompt?: string | null
          narration?: Json | null
          owner_id?: string
          request_id?: string
          shot_id?: string
          state?: string
          updated_at?: string
          video_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "character_film_takes_film_id_fkey"
            columns: ["film_id"]
            isOneToOne: false
            referencedRelation: "character_films"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "character_film_takes_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "character_film_shots"
            referencedColumns: ["id"]
          },
        ]
      }
      character_films: {
        Row: {
          audio_mode: string
          cap_cents: number | null
          chapters: NonNullable<Json>
          created_at: string
          error: string | null
          estimated_usd: number
          final_video_path: string | null
          hook_plan: Json | null
          id: string
          image_path: string
          lease_token: string | null
          lease_until: string | null
          music_path: string | null
          narration: NonNullable<Json>
          output_history: NonNullable<Json>
          owner_id: string
          preparation: Json | null
          request_id: string
          reserved_cents: number
          scenes: NonNullable<Json>
          script: string
          seconds: number
          state: string
          stitch_sections: Json | null
          title: string
          updated_at: string
          warmup_id: string | null
        }
        ComputedFields: never
        Insert: {
          audio_mode: string
          cap_cents?: number | null
          chapters?: NonNullable<Json>
          created_at?: string
          error?: string | null
          estimated_usd: number
          final_video_path?: string | null
          hook_plan?: Json | null
          id?: string
          image_path: string
          lease_token?: string | null
          lease_until?: string | null
          music_path?: string | null
          narration?: NonNullable<Json>
          output_history?: NonNullable<Json>
          owner_id: string
          preparation?: Json | null
          request_id: string
          reserved_cents?: number
          scenes?: NonNullable<Json>
          script: string
          seconds: number
          state?: string
          stitch_sections?: Json | null
          title: string
          updated_at?: string
          warmup_id?: string | null
        }
        Update: {
          audio_mode?: string
          cap_cents?: number | null
          chapters?: NonNullable<Json>
          created_at?: string
          error?: string | null
          estimated_usd?: number
          final_video_path?: string | null
          hook_plan?: Json | null
          id?: string
          image_path?: string
          lease_token?: string | null
          lease_until?: string | null
          music_path?: string | null
          narration?: NonNullable<Json>
          output_history?: NonNullable<Json>
          owner_id?: string
          preparation?: Json | null
          request_id?: string
          reserved_cents?: number
          scenes?: NonNullable<Json>
          script?: string
          seconds?: number
          state?: string
          stitch_sections?: Json | null
          title?: string
          updated_at?: string
          warmup_id?: string | null
        }
        Relationships: []
      }
      elevenlabs_speech_slots: {
        Row: {
          lease_token: string | null
          lease_until: string | null
          slot: number
        }
        ComputedFields: never
        Insert: {
          lease_token?: string | null
          lease_until?: string | null
          slot: number
        }
        Update: {
          lease_token?: string | null
          lease_until?: string | null
          slot?: number
        }
        Relationships: []
      }
      explainer_exports: {
        Row: {
          assembly_retries: number | null
          caption_config: Json | null
          continuous_narration: boolean
          created_at: string
          data_look: string | null
          drawing_hand: string
          edit_request: Json | null
          error: string | null
          export_resolution: string | null
          format: string
          hook_report: Json | null
          host: string
          id: string
          lease: string | null
          lease_until: string | null
          music_attempted: boolean
          music_brief: string | null
          music_config: NonNullable<Json>
          music_job_id: string | null
          music_note: string | null
          music_path: string | null
          music_url: string | null
          operation: string | null
          output_history: NonNullable<Json>
          output_path: string | null
          owner_id: string
          pacing: string
          presenter_mode: string | null
          presenter_reference: string | null
          progress: string
          prompt: string | null
          scenes: NonNullable<Json>
          seconds: number
          state: string
          story_draft: Json | null
          thumbnail_path: string | null
          topic: string
          voice: string
          voice_emotion: string | null
          watermark_config: Json | null
          whiteboard_export_timing: Json | null
          whiteboard_options: Json | null
          whiteboard_style: string
          whiteboard_transition: string | null
        }
        ComputedFields: never
        Insert: {
          assembly_retries?: number | null
          caption_config?: Json | null
          continuous_narration?: boolean
          created_at?: string
          data_look?: string | null
          drawing_hand?: string
          edit_request?: Json | null
          error?: string | null
          export_resolution?: string | null
          format: string
          hook_report?: Json | null
          host: string
          id: string
          lease?: string | null
          lease_until?: string | null
          music_attempted?: boolean
          music_brief?: string | null
          music_config?: NonNullable<Json>
          music_job_id?: string | null
          music_note?: string | null
          music_path?: string | null
          music_url?: string | null
          operation?: string | null
          output_history?: NonNullable<Json>
          output_path?: string | null
          owner_id?: string
          pacing?: string
          presenter_mode?: string | null
          presenter_reference?: string | null
          progress?: string
          prompt?: string | null
          scenes?: NonNullable<Json>
          seconds: number
          state?: string
          story_draft?: Json | null
          thumbnail_path?: string | null
          topic: string
          voice?: string
          voice_emotion?: string | null
          watermark_config?: Json | null
          whiteboard_options?: Json | null
          whiteboard_export_timing?: Json | null
          whiteboard_style?: string
          whiteboard_transition?: string | null
        }
        Update: {
          assembly_retries?: number | null
          caption_config?: Json | null
          continuous_narration?: boolean
          created_at?: string
          data_look?: string | null
          drawing_hand?: string
          edit_request?: Json | null
          error?: string | null
          export_resolution?: string | null
          format?: string
          hook_report?: Json | null
          host?: string
          id?: string
          lease?: string | null
          lease_until?: string | null
          music_attempted?: boolean
          music_brief?: string | null
          music_config?: NonNullable<Json>
          music_job_id?: string | null
          music_note?: string | null
          music_path?: string | null
          music_url?: string | null
          operation?: string | null
          output_history?: NonNullable<Json>
          output_path?: string | null
          owner_id?: string
          pacing?: string
          presenter_mode?: string | null
          presenter_reference?: string | null
          progress?: string
          prompt?: string | null
          scenes?: NonNullable<Json>
          seconds?: number
          state?: string
          story_draft?: Json | null
          thumbnail_path?: string | null
          topic?: string
          voice?: string
          voice_emotion?: string | null
          watermark_config?: Json | null
          whiteboard_options?: Json | null
          whiteboard_export_timing?: Json | null
          whiteboard_style?: string
          whiteboard_transition?: string | null
        }
        Relationships: []
      }
      joined_film_hook_checks: {
        Row: {
          clip_chapters: Json | null
          clip_seconds: Json | null
          clip_words: NonNullable<Json>
          created_at: string
          film_url: string | null
          hook: NonNullable<Json>
          id: string
          lease: string | null
          lease_until: string | null
          media_path: string | null
          next_poll_at: string
          owner_id: string
          report: Json | null
          review_batch: number
          review_started: boolean
          state: string
          stitch_id: string
          transcript_started: boolean
          words: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          clip_chapters?: Json | null
          clip_seconds?: Json | null
          clip_words: NonNullable<Json>
          created_at?: string
          film_url?: string | null
          hook: NonNullable<Json>
          id?: string
          lease?: string | null
          lease_until?: string | null
          media_path?: string | null
          next_poll_at?: string
          owner_id: string
          report?: Json | null
          review_batch?: number
          review_started?: boolean
          state?: string
          stitch_id: string
          transcript_started?: boolean
          words: NonNullable<Json>
        }
        Update: {
          clip_chapters?: Json | null
          clip_seconds?: Json | null
          clip_words?: NonNullable<Json>
          created_at?: string
          film_url?: string | null
          hook?: NonNullable<Json>
          id?: string
          lease?: string | null
          lease_until?: string | null
          media_path?: string | null
          next_poll_at?: string
          owner_id?: string
          report?: Json | null
          review_batch?: number
          review_started?: boolean
          state?: string
          stitch_id?: string
          transcript_started?: boolean
          words?: NonNullable<Json>
        }
        Relationships: []
      }
      social_research_cache: {
        Row: {
          expires_at: string
          fetched_at: string | null
          kind: string
          lease_id: string | null
          lease_until: string | null
          normalized_query: string
          payload: Json | null
          recency: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string
          fetched_at?: string | null
          kind: string
          lease_id?: string | null
          lease_until?: string | null
          normalized_query: string
          payload?: Json | null
          recency: string
        }
        Update: {
          expires_at?: string
          fetched_at?: string | null
          kind?: string
          lease_id?: string | null
          lease_until?: string | null
          normalized_query?: string
          payload?: Json | null
          recency?: string
        }
        Relationships: []
      }
      story_projects: {
        Row: {
          caption_config: Json | null
          category: string
          created_at: string
          id: string
          owner_id: string
          progress: string
          project_type: string | null
          state: NonNullable<Json>
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caption_config?: Json | null
          category: string
          created_at?: string
          id?: string
          owner_id?: string
          progress?: string
          project_type?: string | null
          state?: NonNullable<Json>
          title: string
          updated_at?: string
        }
        Update: {
          caption_config?: Json | null
          category?: string
          created_at?: string
          id?: string
          owner_id?: string
          progress?: string
          project_type?: string | null
          state?: NonNullable<Json>
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      title_ideas: {
        Row: {
          created_at: string
          favorite: boolean
          id: string
          niche: string
          owner_id: string
          style: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          favorite?: boolean
          id?: string
          niche?: string
          owner_id?: string
          style?: string | null
          title: string
        }
        Update: {
          created_at?: string
          favorite?: boolean
          id?: string
          niche?: string
          owner_id?: string
          style?: string | null
          title?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_character_film: {
        Args: { p_id: string; p_token: string }
        Returns: boolean
      }
      claim_elevenlabs_speech_slot: {
        Args: { p_token: string }
        Returns: number
      }
      claim_explainer_export: {
        Args: { token: string }
        Returns: {
          assembly_retries: number | null
          caption_config: Json | null
          continuous_narration: boolean
          created_at: string
          data_look: string | null
          drawing_hand: string
          edit_request: Json | null
          error: string | null
          export_resolution: string | null
          format: string
          hook_report: Json | null
          host: string
          id: string
          lease: string | null
          lease_until: string | null
          music_attempted: boolean
          music_brief: string | null
          music_config: NonNullable<Json>
          music_job_id: string | null
          music_note: string | null
          music_path: string | null
          music_url: string | null
          operation: string | null
          output_history: NonNullable<Json>
          output_path: string | null
          owner_id: string
          pacing: string
          presenter_mode: string | null
          presenter_reference: string | null
          progress: string
          prompt: string | null
          scenes: NonNullable<Json>
          seconds: number
          state: string
          story_draft: Json | null
          thumbnail_path: string | null
          topic: string
          voice: string
          voice_emotion: string | null
          watermark_config: Json | null
          whiteboard_export_timing: Json | null
          whiteboard_options: Json | null
          whiteboard_style: string
          whiteboard_transition: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "explainer_exports"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_joined_film_hook_check: {
        Args: { p_token: string }
        Returns: {
          clip_words: Json
          hook: Json
          id: string
          owner_id: string
          words: Json
        }[]
      }
      claim_social_research: {
        Args: {
          p_force: boolean
          p_kind: string
          p_lease_id: string
          p_query: string
          p_recency: string
        }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      install_character_film_chapter: {
        Args: {
          p_chapter: number
          p_id: string
          p_owner: string
          p_scenes: Json
          p_shots: Json
        }
        Returns: undefined
      }
      project_preview_media: {
        Args: {
          character_ids?: string[]
          export_ids?: string[]
          project_ids?: string[]
        }
        Returns: {
          id: string
          kind: string
          poster: string
          scene: string
          scene_bucket: string
          video: string
        }[]
      }
      release_elevenlabs_speech_slot: {
        Args: { p_slot: number; p_token: string }
        Returns: boolean
      }
      reserve_character_cost: {
        Args: { p_cents: number; p_id: string; p_owner: string }
        Returns: boolean
      }
      resize_character_script: {
        Args: {
          p_chapters: Json
          p_estimated: number
          p_id: string
          p_owner: string
          p_preparation: Json
          p_script: string
          p_seconds: number
          p_shots: Json
          p_token: string
        }
        Returns: undefined
      }
      save_explainer_scene: {
        Args: {
          p_id: string
          p_index: number
          p_operation?: string
          p_patch: Json
          p_progress?: string
          p_set_operation?: boolean
          p_token: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin"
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
  public: {
    Enums: {
      app_role: ["admin"],
    },
  },
} as const
