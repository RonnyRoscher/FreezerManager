import type {
  Category,
  Compartment,
  Freezer,
  FreezerWithCompartments,
  HouseholdRef,
  HouseholdSummary,
  Item,
  ItemInput,
  ItemView,
  Profile,
  ProfileSummary,
  Removal,
} from '../domain/types';
import type { QuantityDefault } from '../domain/quantity';

/** Each filled-in value once (trimmed), sorted for German. */
export function distinctValues(values: (string | null | undefined)[]): string[] {
  const filled = values.map((v) => v?.trim() ?? '').filter((v) => v !== '');
  return [...new Set(filled)].sort((a, b) => a.localeCompare(b, 'de'));
}

/** Thrown when deleting a freezer, compartment or category that still has items. */
export class InUseError extends Error {
  constructor(public count: number) {
    super(`In use by ${count} items`);
    this.name = 'InUseError';
  }
}

/** The withdrawal log does not exist yet (database migration 0003 not run). */
export class RemovalsUnavailableError extends Error {
  constructor() {
    super('Removals log not set up');
    this.name = 'RemovalsUnavailableError';
  }
}

export class DuplicateShortCodeError extends Error {
  constructor() {
    super('Duplicate short code');
    this.name = 'DuplicateShortCodeError';
  }
}

export type Session = { email: string } | null;

export type FreezerDraft = { id?: string; name: string; sort_order: number };
export type CompartmentDraft = { id?: string; freezer_id: string; name: string; sort_order: number };
export type CategoryDraft = { id?: string; name: string; max_months: number };

export interface Repository {
  getSession(): Promise<Session>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  onAuthChange(cb: (s: Session) => void): () => void;
  updatePassword(password: string): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;

  listItems(): Promise<ItemView[]>;
  getItem(id: string): Promise<ItemView | null>;
  findItemByShortCode(code: string): Promise<ItemView | null>;
  /** Names of the items in stock and of withdrawn items, each once, sorted. */
  listItemNames(): Promise<string[]>;
  /** Filled-in details of the items in stock and of withdrawn items, each once, sorted. */
  listItemDetails(): Promise<string[]>;
  /** Per name: weight or volume and count unit of its newest entry (stock and withdrawn). */
  listQuantityDefaults(): Promise<QuantityDefault[]>;
  createItem(input: ItemInput): Promise<Item>;
  updateItem(id: string, input: ItemInput): Promise<Item>;
  /** Returns the deleted item, or null if it no longer exists. */
  removeItem(id: string): Promise<Item | null>;
  /** Re-inserts a removed item with the same id and short code. */
  restoreItem(item: Item): Promise<void>;
  subscribeItems(onChange: () => void): () => void;
  /** Withdrawals of the active household, oldest first. */
  listRemovals(): Promise<Removal[]>;

  listFreezers(): Promise<FreezerWithCompartments[]>;
  saveFreezer(f: FreezerDraft): Promise<Freezer>;
  deleteFreezer(id: string): Promise<void>;
  saveCompartment(c: CompartmentDraft): Promise<Compartment>;
  deleteCompartment(id: string): Promise<void>;
  listCategories(): Promise<Category[]>;
  saveCategory(c: CategoryDraft): Promise<Category>;
  deleteCategory(id: string): Promise<void>;

  getProfile(): Promise<Profile | null>;
  /** Admin only. */
  listHouseholds(): Promise<HouseholdSummary[]>;
  /** Admin only. Seeds the default categories. */
  createHousehold(name: string): Promise<HouseholdRef>;
  /** Admin only. */
  renameHousehold(id: string, name: string): Promise<void>;
  /** Admin only. Throws an Error carrying the database message. */
  deleteHousehold(id: string): Promise<void>;
  /** Admin only. */
  listProfiles(): Promise<ProfileSummary[]>;
  /** Admin only. */
  setMemberHousehold(userId: string, householdId: string | null): Promise<void>;
  /** Admin only. null returns to the own household. */
  setActiveHousehold(householdId: string | null): Promise<void>;
}
