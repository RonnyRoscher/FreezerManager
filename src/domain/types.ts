export type Freezer = { id: string; name: string; sort_order: number };

export type Compartment = { id: string; freezer_id: string; name: string; sort_order: number };

export type FreezerWithCompartments = Freezer & { compartments: Compartment[] };

export type Category = { id: string; name: string; max_months: number };

export type Item = {
  id: string;
  short_code: string;
  name: string;
  details: string | null;
  quantity: string | null;
  category_id: string;
  compartment_id: string;
  frozen_at: string;
  created_at: string;
};

export type ItemInput = Omit<Item, 'id' | 'short_code' | 'created_at'>;

/** A withdrawn item as logged by the database (table removals). removed_at is an ISO timestamp. */
export type Removal = {
  id: string;
  item_id: string;
  name: string;
  /** Missing before migration 0004. */
  details?: string | null;
  category_id: string | null;
  category_name: string;
  quantity: string | null;
  frozen_at: string;
  removed_at: string;
};

export type ItemView = Item & { category: Category; compartment: Compartment; freezer: Freezer };

export type ExpiryStatus = 'ok' | 'soon' | 'overdue';

export type HouseholdRef = { id: string; name: string };

export type Profile = {
  userId: string;
  email: string;
  isAdmin: boolean;
  household: HouseholdRef | null;
  activeHousehold: HouseholdRef | null;
};

export type HouseholdSummary = HouseholdRef & { memberCount: number };

export type ProfileSummary = { userId: string; email: string; isAdmin: boolean; householdId: string | null };
