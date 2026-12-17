export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          phone: string | null;
          birthday: string | null;
          locality: string | null;
          profession: string | null;
          industry: string | null;
          interests: string[] | null;
          avatar_url: string | null;
          app_role: "member" | "staff" | "admin";
          staff_role: "general" | "marketing" | "technical" | null;
          membership_state: "none" | "active" | "payment_pending" | "suspended" | "expired" | "cancelled";
          member_number: string | null;
          founding_member_sequence: number | null;
          membership_plan: string | null;
          membership_tier_id: string | null;
          membership_started_at: string | null;
          membership_expires_at: string | null;
          pending_membership_plan: string | null;
          pending_membership_tier_id: string | null;
          pending_membership_source: "razorpay" | "complimentary" | "offline" | "legacy" | null;
          membership_status_context: string | null;
          payment_offer_expires_at: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
          deletion_reference: string | null;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          phone?: string | null;
          birthday?: string | null;
          locality?: string | null;
          profession?: string | null;
          industry?: string | null;
          interests?: string[] | null;
          avatar_url?: string | null;
          app_role?: "member" | "staff" | "admin";
          staff_role?: "general" | "marketing" | "technical" | null;
          membership_state?: "none" | "active" | "payment_pending" | "suspended" | "expired" | "cancelled";
          member_number?: string | null;
          founding_member_sequence?: number | null;
          membership_plan?: string | null;
          membership_tier_id?: string | null;
          membership_started_at?: string | null;
          membership_expires_at?: string | null;
          pending_membership_plan?: string | null;
          pending_membership_tier_id?: string | null;
          pending_membership_source?: "razorpay" | "complimentary" | "offline" | "legacy" | null;
          membership_status_context?: string | null;
          payment_offer_expires_at?: string | null;
          created_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
          deletion_reference?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      get_membership_purchase_options: { Args: Record<string, never>; Returns: { annual_price_paise:number; founding_price_paise:number; active_annual_credit_paise:number; founding_payable_paise:number; founding_places_remaining:number; is_upgrade:boolean } };
      get_available_membership_tiers: { Args: Record<string, never>; Returns: PurchasableMembershipTier[] };
      get_eligible_membership_upgrades: { Args: Record<string, never>; Returns: PurchasableMembershipTier[] };
      get_my_business_profile: { Args: Record<string, never>; Returns: BusinessProfile | null };
      save_my_business_profile: { Args: { p_display_name:string;p_business_name:string;p_role_title:string;p_industry:string;p_city:string;p_summary:string;p_interests:string[];p_website_url:string;p_linkedin_url:string;p_publish:boolean }; Returns:void };
      search_business_directory: { Args: { p_query?:string|null;p_industry?:string|null;p_role?:string|null;p_interest?:string|null;p_limit?:number }; Returns:BusinessDirectoryResult[] };
      get_published_membership_slots_for_admin: { Args: Record<string, never>; Returns: MembershipTierSlot[] };
      list_membership_tiers_for_admin: { Args: Record<string, never>; Returns: ManagedMembershipTier[] };
      save_membership_tier: { Args: { p_id:string|null;p_name:string;p_description:string;p_classification:"standard"|"premium";p_price_paise:number;p_validity_months:number|null;p_allocation_limit:number|null;p_upgrades_enabled:boolean;p_active_term_credit_enabled:boolean;p_short_summary?:string|null }; Returns:string };
      publish_membership_tier: { Args:{p_tier_id:string;p_display_slot:number};Returns:void };
      retire_membership_tier: { Args:{p_tier_id:string};Returns:void };
      get_public_upcoming_event: {
        Args: Record<string, never>;
        Returns: PublicUpcomingEvent[];
      };
      get_public_membership_tiers: {
        Args: Record<string, never>;
        Returns: PublicMembershipTier[];
      };
      get_public_featured_membership_tier: {
        Args: Record<string, never>;
        Returns: FeaturedMembershipTier[];
      };
      validate_membership_invitation: {
        Args: { p_token: string };
        Returns: { email: string; expires_at: string; status: string }[];
      };
      preview_complimentary_invitations: { Args: { p_rows: Json }; Returns: ComplimentaryPreviewRow[] };
      create_complimentary_invitations: { Args: { p_rows: Json; p_tier_id: string; p_message: string; p_note: string; p_valid_days?: number }; Returns: ComplimentaryPreviewRow[] };
      list_complimentary_invitations: { Args: Record<string, never>; Returns: ComplimentaryInvitation[] };
      resend_complimentary_invitation: { Args: { p_invitation_id: string; p_valid_days?: number }; Returns: undefined };
      revoke_complimentary_invitation: { Args: { p_invitation_id: string }; Returns: undefined };
      get_invitation_offer: { Args: { p_token: string }; Returns: { offer_kind: string; tier_name: string | null; validity_months: number | null; offer_source: string | null }[] };
      get_invitation_membership_tiers: {
        Args: { p_token: string };
        Returns: InvitationMembershipTier[];
      };
      accept_membership_invitation: {
        Args: { p_token: string };
        Returns: string;
      };
      get_active_member_benefits: {
        Args: Record<string, never>;
        Returns: {
          category: string;
          benefit_title: string;
          partner_name: string;
          location: string;
          benefit_description: string;
          redemption_instructions: string;
          terms: string;
        }[];
      };
      get_member_events: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          title: string;
          description: string;
          venue: string;
          starts_at: string;
          booking_closes_at: string;
          refund_cutoff_at: string;
          capacity: number;
          price_paise: number;
          max_guests_per_member: number;
          pricing_model: "fixed_booking" | "per_person";
          seats_available: number;
          audience: "all_members" | "founding_members";
          can_book: boolean;
        }[];
      };
      create_event_booking: {
        Args: { p_event_id: string; p_guest_names?: string[] };
        Returns: string;
      };
      get_my_event_bookings: {
        Args: Record<string, never>;
        Returns: {
          booking_id: string;
          event_id: string;
          title: string;
          venue: string;
          starts_at: string;
          guest_names: string[];
          seats: number;
          status: "pending_payment" | "confirmed" | "cancelled" | string;
          amount_paise: number;
          payment_status: "unpaid" | "paid" | "refund_pending" | "refunded" | "not_required";
          booking_source: "member_payment" | "complimentary";
          reservation_expires_at: string | null;
          cancelled_at: string | null;
          can_cancel: boolean;
          refund_eligible: boolean;
          cancelled_by: "member" | "club" | "system" | null;
        }[];
      };
      cancel_event_booking: {
        Args: { p_booking_id: string };
        Returns: string;
      };
      expire_my_event_reservations: {
        Args: Record<string, never>;
        Returns: number | boolean | void;
      };
      submit_member_support_request: {
        Args: { p_category: string; p_message: string };
        Returns: string;
      };
      list_my_support_requests: {
        Args: Record<string, never>;
        Returns: MemberSupportRequest[];
      };
      get_account_deletion_eligibility: { Args: Record<string, never>; Returns: AccountDeletionEligibility };
      validate_account_deletion_support_context: { Args: { p_context: string }; Returns: boolean };
      consume_account_deletion_support_context: { Args: { p_context: string }; Returns: void };
      submit_account_deletion_support_request: { Args: { p_context: string; p_message: string }; Returns: string };
      list_enquiries_for_staff: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          full_name: string;
          email: string;
          phone: string;
          status: "new" | "contacted" | "approved" | "rejected" | "archived";
          created_at: string | null;
        }[];
      };
      get_active_member_benefit_catalogue: {
        Args: Record<string, never>;
        Returns: {
          category: string; benefit_title: string; partner_name: string; location: string;
          benefit_description: string; redemption_instructions: string; terms: string;
          locations: { id: string; name: string; address: string }[];
        }[];
      };
      approve_enquiry_and_create_invitation: {
        Args: { p_enquiry_id: string };
        Returns: string;
      };
      reject_enquiry: {
        Args: { p_enquiry_id: string };
        Returns: void;
      };
      reissue_enquiry_invitation: {
        Args: { p_enquiry_id: string };
        Returns: string;
      };
      list_support_requests_for_staff: {
        Args: { p_status?: string | null };
        Returns: {
          id: string;
          category: string;
          message: string;
          status: "open" | "in_progress" | "resolved" | "closed";
          full_name: string | null;
          email: string;
          member_number: string | null;
          membership_state: string;
          created_at: string | null;
        }[];
      };
      update_support_request_status: {
        Args: { p_request_id: string; p_status: string };
        Returns: void;
      };
      get_technical_diagnostics: {
        Args: Record<string, never>;
        Returns: Json;
      };
      get_pending_refund_count: {
        Args: Record<string, never>;
        Returns: number;
      };
      list_refunds_for_admin: {
        Args: Record<string, never>;
        Returns: {
          booking_id: string;
          event_id: string;
          event_title: string;
          event_cancelled: boolean;
          cancelled_by: "member" | "club" | "system" | null;
          member_name: string | null;
          member_email: string;
          member_number: string | null;
          amount_paise: number;
          cancelled_at: string | null;
          payment_status: string;
          razorpay_payment_id: string;
          razorpay_refund_id: string | null;
          refund_status: "requested" | "processing" | "processed" | "failed";
          refund_source: string | null;
          refund_updated_at: string | null;
          failure_reason: string | null;
        }[];
      };
      list_members_for_management: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          full_name: string | null;
          email: string;
          member_number: string | null;
          membership_state: Profile["membership_state"];
        }[];
      };
      set_member_access_state: {
        Args: { p_member_id: string; p_action: "suspend" | "reactivate"; p_reason: string };
        Returns: void;
      };
      get_member_admin_record: { Args: { p_member_id: string }; Returns: Json };
      add_member_admin_note: { Args: { p_member_id: string; p_note: string }; Returns: string };
      export_members_for_management: { Args: Record<string, never>; Returns: Json };
      get_member_membership_control: { Args: { p_member_id: string }; Returns: Json };
      admin_update_member_profile: { Args: { p_member_id: string; p_full_name: string; p_phone: string; p_reason: string }; Returns: Json };
      admin_cancel_membership: { Args: { p_member_id: string; p_reason: string }; Returns: void };
      admin_revoke_pending_membership_offer: { Args: { p_member_id: string; p_reason: string }; Returns: void };
      admin_change_membership_expiry: { Args: { p_member_id: string; p_new_expiry: string; p_reason: string }; Returns: void };
      admin_grant_complimentary_membership: { Args: { p_member_id: string; p_plan: "founding_lifetime" | "annual"; p_reason: string }; Returns: void };
      admin_restore_cancelled_membership_offer: { Args: { p_member_id: string; p_reason: string }; Returns: Json };
      admin_restore_expired_membership_complimentary: { Args: { p_member_id: string; p_reason: string }; Returns: void };
      admin_reopen_expired_membership_for_payment: { Args: { p_member_id: string; p_reason: string }; Returns: Json };
      admin_record_offline_membership_payment: {
        Args: { p_member_id: string; p_plan: "founding_lifetime" | "annual"; p_amount_paise: number; p_payment_method: string; p_transaction_reference: string; p_payment_received_at: string; p_reason: string };
        Returns: void;
      };
      list_events_for_management: {
        Args: Record<string, never>;
        Returns: {
          id: string; title: string; description: string; venue: string; starts_at: string;
          booking_closes_at: string; refund_cutoff_at: string; capacity: number; price_paise: number;
          max_guests_per_member: number; pricing_model: "per_person" | "fixed_booking";
          status: "draft" | "published" | "cancelled" | "completed"; booked_seats: number; held_seats: number; audience: "all_members" | "founding_members"; short_summary: string | null;
        }[];
      };
      export_event_bookings_for_management: {
        Args: { p_event_id: string };
        Returns: EventBookingExportRow[];
      };
      save_event: {
        Args: { p_id: string | null; p_title: string; p_description: string; p_venue: string; p_starts_at: string; p_booking_closes_at: string; p_refund_cutoff_at: string; p_capacity: number; p_price_paise: number; p_max_guests_per_member: number; p_pricing_model: string; p_status: string; p_capacity_change_reason?: string | null };
        Returns: string;
      };
      check_event_deletion: { Args: { p_id: string }; Returns: Json };
      set_event_audience: { Args: { p_event_id: string; p_audience: "all_members" | "founding_members" }; Returns: void };
      get_event_cancellation_impact: { Args: { p_event_id: string }; Returns: EventCancellationImpact };
      cancel_event: { Args: { p_event_id: string; p_reason: string; p_share_reason: boolean }; Returns: EventCancellationImpact };
      set_event_short_summary: { Args: { p_event_id: string; p_short_summary: string | null }; Returns: void };
      delete_event: { Args: { p_id: string }; Returns: void };
      grant_complimentary_event_booking: { Args: { p_event_id: string; p_email: string; p_guest_names: string[]; p_reason: string }; Returns: string };
      list_partner_content_for_management: { Args: Record<string, never>; Returns: ManagedPartnerContent[] };
      list_partner_properties_for_management: { Args: Record<string, never>; Returns: ManagedPartnerProperty[] };
      save_partner: { Args: { p_id: string | null; p_name: string; p_slug: string; p_category: string; p_description: string; p_location: string; p_website: string | null; p_status: string }; Returns: string };
      save_benefit: { Args: { p_id: string | null; p_partner_id: string; p_title: string; p_description: string; p_redemption_instructions: string; p_terms: string; p_status: string }; Returns: string };
      save_partner_property: { Args: { p_id: string | null; p_partner_id: string; p_name: string; p_slug: string; p_address: string; p_status: string }; Returns: string };
      save_partner_property_contact: { Args: { p_property_id: string; p_email: string | null; p_phone: string | null }; Returns: void };
      set_property_reservation_settings: { Args: { p_property_id: string; p_visit_types: VisitType[]; p_max_guests: number }; Returns: void };
      get_reservable_properties: { Args: Record<string, never>; Returns: ReservableProperty[] };
      request_property_reservation: { Args: { p_property_id: string; p_kind: VisitType; p_starts_at: string; p_ends_at: string | null; p_rooms: number | null; p_service: string | null; p_guest_names: string[]; p_note: string | null }; Returns: string };
      list_my_property_reservations: { Args: Record<string, never>; Returns: MyPropertyReservation[] };
      cancel_my_property_reservation: { Args: { p_id: string; p_reason?: string | null }; Returns: void };
      answer_property_reservation_alternative: { Args: { p_id: string; p_accept: boolean }; Returns: void };
      get_property_reservation_by_token: { Args: { p_token: string }; Returns: PropertyReservationView | null };
      respond_property_reservation_by_token: { Args: { p_token: string; p_action: ReservationResponse; p_note?: string | null; p_reason?: string | null; p_proposed_starts_at?: string | null; p_proposed_ends_at?: string | null }; Returns: string };
      list_property_reservations_for_concierge: { Args: Record<string, never>; Returns: ConciergeReservation[] };
      concierge_respond_property_reservation: { Args: { p_id: string; p_action: ReservationResponse; p_note?: string | null; p_reason?: string | null; p_proposed_starts_at?: string | null; p_proposed_ends_at?: string | null }; Returns: void };
      concierge_resend_property_link: { Args: { p_id: string }; Returns: void };
      concierge_cancel_property_reservation: { Args: { p_id: string; p_reason: string }; Returns: void };
      issue_my_card_pass: { Args: Record<string, never>; Returns: MemberCardPass };
      verify_member_card: { Args: { p_pass: string }; Returns: MemberCardVerification };
      mark_reservation_attendance_by_token: { Args: { p_token: string; p_outcome: AttendanceOutcome; p_note?: string | null }; Returns: string };
      concierge_mark_reservation_attendance: { Args: { p_id: string; p_outcome: AttendanceOutcome; p_note?: string | null }; Returns: void };
      concierge_waive_reservation_strike: { Args: { p_id: string; p_reason: string }; Returns: void };
      concierge_restore_reservation_access: { Args: { p_member_id: string; p_reason: string }; Returns: void };
      list_reservation_flags: { Args: Record<string, never>; Returns: ReservationFlag[] };
      get_my_reservation_access: { Args: Record<string, never>; Returns: MyReservationAccess };
      check_partner_deletion: { Args: { p_id: string }; Returns: Json };
      delete_partner: { Args: { p_id: string }; Returns: void };
      delete_benefit: { Args: { p_id: string }; Returns: void };
      delete_partner_property: { Args: { p_id: string }; Returns: void };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type AccountDeletionEligibility = { allowed: boolean; block_reason: "upcoming_bookings" | "pending_refunds" | null; upcoming_event_bookings: number; upcoming_property_bookings: number; pending_refunds: number; support_context: string | null };
export type MemberBenefit = Database["public"]["Functions"]["get_active_member_benefits"]["Returns"][number];
export type MemberBenefitCatalogueItem = Database["public"]["Functions"]["get_active_member_benefit_catalogue"]["Returns"][number];
export type MemberEvent = Database["public"]["Functions"]["get_member_events"]["Returns"][number];
export type MyEventBooking = Database["public"]["Functions"]["get_my_event_bookings"]["Returns"][number];
export type StaffEnquiry = Database["public"]["Functions"]["list_enquiries_for_staff"]["Returns"][number];
export type StaffSupportRequest = Database["public"]["Functions"]["list_support_requests_for_staff"]["Returns"][number];
export type MemberSupportRequest = {
  id: string;
  category: string;
  message: string;
  status: "open" | "in_progress" | "resolved";
  created_at: string;
  updated_at: string;
};
export type AdminRefund = Database["public"]["Functions"]["list_refunds_for_admin"]["Returns"][number];
export type ManagedMember = Database["public"]["Functions"]["list_members_for_management"]["Returns"][number];

export type ManagedPartnerContent = {
  partner_id: string; partner_name: string; slug: string; category: string; partner_description: string;
  location: string; website: string | null; partner_status: "draft" | "active" | "inactive";
  benefit_id: string | null; benefit_title: string | null; benefit_description: string | null;
  redemption_instructions: string | null; terms: string | null; benefit_status: "draft" | "active" | "inactive" | null;
};
export type VisitType = "stay" | "visit";
export type ReservationResponse = "confirm" | "propose" | "decline";
export type PropertyReservationStatus = "requested" | "alternative_proposed" | "confirmed" | "declined" | "cancelled" | "expired" | "completed" | "attended" | "no_show";
export type AttendanceOutcome = "attended" | "no_show" | "misuse";
export type MemberCardPass = { token: string; expires_at: string };
export type MemberCardVerification = { valid: boolean; reason: "unknown" | "expired" | "inactive" | null; member_name?: string; member_number?: string | null; founding_sequence?: number | null; tier_name?: string | null; membership_state?: string; member_since?: string | null;
  reservations?: { reference: string; property_name: string; partner_name: string; kind: VisitType; starts_at: string; ends_at: string | null; guests: string[]; rooms: number | null; service: string | null }[] };
export type ReservationFlag = { type: "paused" | "strike" | "attendance_unconfirmed" | "late_cancellations" | "repeated_guest"; member_id: string | null; member_name: string | null; member_number: string | null; since: string | null; detail: string };
export type MyReservationAccess = { paused: boolean; paused_at: string | null; strikes: number };
export type ReservableProperty = { property_id: string; property_name: string; partner_name: string; category: string; address: string; visit_types: VisitType[]; max_guests: number };
export type MyPropertyReservation = {
  id: string; reference: string; status: PropertyReservationStatus; kind: VisitType; property_name: string; partner_name: string; address: string;
  starts_at: string; ends_at: string | null; rooms: number | null; service: string | null; guest_names: string[]; note: string | null;
  proposed_starts_at: string | null; proposed_ends_at: string | null; property_note: string | null; decline_reason: string | null;
  cancelled_by: "member" | "club" | null; cancellation_reason: string | null; created_at: string; can_cancel: boolean;
};
export type PropertyReservationView = {
  reference: string; kind: VisitType; property_name: string; partner_name: string; address: string; property_phone: string | null;
  member_name: string; member_number: string | null; starts_at: string; ends_at: string | null; rooms: number | null; service: string | null;
  guests: string[]; note: string | null; proposed_starts_at: string | null; proposed_ends_at: string | null; property_note: string | null;
  decline_reason: string | null; cancellation_reason: string | null; response_due_at: string; status: PropertyReservationStatus; can_respond: boolean; member_active: boolean;
  can_mark_attendance: boolean; can_mark_no_show: boolean; attendance_from: string; attendance_deadline: string; attendance_auto: boolean; misuse_reported: boolean; attendance_note: string | null;
};
export type ConciergeReservation = {
  id: string; reference: string; status: PropertyReservationStatus; kind: VisitType; property_name: string; partner_name: string;
  property_email: string | null; property_phone: string | null; member_id: string; member_name: string; member_number: string | null; member_email: string | null; member_phone: string | null;
  starts_at: string; ends_at: string | null; rooms: number | null; service: string | null; guest_names: string[]; note: string | null;
  proposed_starts_at: string | null; proposed_ends_at: string | null; property_note: string | null; decline_reason: string | null;
  response_due_at: string; escalated_at: string | null; responded_via: "link" | "concierge" | null; cancelled_by: "member" | "club" | null;
  cancellation_reason: string | null; created_at: string; overdue: boolean;
  misuse_reported: boolean; attendance_note: string | null; attendance_marked_via: "link" | "concierge" | "auto" | null; strike_waived: boolean; member_strikes: number; member_paused: boolean;
};
export type ManagedPartnerProperty = {
  id: string; partner_id: string; partner_name: string; name: string; slug: string; address: string;
  status: "draft" | "active" | "inactive"; is_primary: boolean; reservation_email: string | null;
  reservation_phone: string | null; visit_types?: VisitType[]; max_guests?: number; created_at: string; updated_at: string;
};

export type MemberAdminRecord = {
  id: string;
  full_name: string | null;
  email: string;
  phone: string | null;
  birthday: string | null;
  locality: string | null;
  profession: string | null;
  industry: string | null;
  member_number: string | null;
  membership_state: Profile["membership_state"];
  account_created_at: string | null;
  last_sign_in_at: string | null;
  profile_updated_at: string | null;
  bookings: { total: number; confirmed: number; pending: number; cancelled: number };
  payments: { paid: number; created: number; failed: number };
  refunds: { pending: number; processed: number };
  support: { total: number; open: number };
  notes: { id: string; note: string; created_at: string; author_name: string }[];
  recent_actions: { action: string; created_at: string; details: Json }[];
};

export type MembershipControl = {
  member_id: string;
  membership_state: Profile["membership_state"];
  plan: string | null;
  founding_sequence: number | null;
  starts_at: string | null;
  expires_at: string | null;
  payment_offer_expires_at?: string | null;
  founding_places_remaining: number;
  terms: { id: string; plan: string; source: string; status: string; starts_at: string; expires_at: string | null; amount_paise: number | null; payment_method: string | null; transaction_reference: string | null; payment_received_at: string | null; reason: string | null; created_at: string }[];
};
export type ManagedEvent = Database["public"]["Functions"]["list_events_for_management"]["Returns"][number];
export type EventBookingExportRow = {
  booking_id: string; member_number: string | null; member_name: string | null; member_email: string;
  guest_names: string[]; seats: number; booking_status: string; payment_status: string;
  booking_source: string; amount_paise: number; booked_at: string;
};
export type MembershipTierSlot={id?:string;display_slot:number;name?:string;price_paise?:number;validity_months?:number|null;allocation_limit?:number|null;allocated?:number;empty:boolean};
export type EventCancellationImpact={confirmed:number;paid:number;unpaid_confirmed:number;refund_total_paise:number;holds:number};
export type PublicUpcomingEvent={title:string;summary:string;venue:string;starts_at:string;audience:"all_members"|"founding_members"};
export type FeaturedMembershipTier={name:string;summary:string;validity_months:number|null;limited:boolean;other_options:boolean};
export type ManagedMembershipTier={id:string;code:string;name:string;description:string;short_summary:string|null;classification:"standard"|"premium";price_paise:number;validity_months:number|null;allocation_limit:number|null;allocated:number;status:"draft"|"published"|"sold_out"|"retired"|"archived";display_slot:number|null;upgrades_enabled:boolean;active_term_credit_enabled:boolean;published_at:string|null;retired_at:string|null;created_at:string};
export type PurchasableMembershipTier={id:string;name:string;description:string;price_paise:number;validity_months:number|null;places_remaining:number|null;credit_paise?:number;payable_paise?:number};
export type PublicMembershipTier={name:string;description:string;price_paise:number;validity_months:number|null;limited:boolean};
/** Complimentary invitations (migration 056). Preview statuses: new | existing_account | open_invitation | invalid | duplicate; after sending, "sent". */
export type ComplimentaryPreviewRow = { row_no?: number; full_name: string; email: string; status: string };
export type ComplimentaryInvitation = { id: string; full_name: string | null; email: string; tier_name: string; offer_message: string | null; offer_source: string | null; offer_note: string | null; status: "active" | "used" | "expired" | "revoked"; created_at: string; expires_at: string; used_at: string | null };
export type InvitationMembershipTier={id:string;name:string;description:string;price_paise:number;validity_months:number|null;places_remaining:number|null};
export type BusinessProfile={member_id:string;display_name:string;business_name:string;role_title:string;industry:string;city:string|null;summary:string;interests:string[];website_url:string|null;linkedin_url:string|null;status:"draft"|"published";published_at:string|null;created_at:string;updated_at:string};
export type BusinessDirectoryResult=Pick<BusinessProfile,"member_id"|"business_name"|"role_title"|"industry"|"city"|"summary"|"interests"|"website_url"|"linkedin_url">&{member_name:string|null};
