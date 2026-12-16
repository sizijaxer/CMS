export interface TrainingCenterLookup {
  pkid: number;
  name: string;
}

export interface PromotionLookup {
  pkid: number;
  promoCode: string;
  topic: string;
}

/** What the form edits, and what Copy and Paste carry over. */
export interface FeaturedPromoItemContent {
  promotionPkid: number;
  /** Promotion2.PromoCode of the promotion; for display, not saved. */
  promoCode: string;
  topic: string;
  description: string;
}

export interface FeaturedPromoItem extends FeaturedPromoItemContent {
  pkid: number;
  /** `yyyy-MM-dd`. */
  scheduleOn: string;
  trainingCenterPkid: number;
  slot: number;
}

/** One place on the schedule. At most one item exists for each. */
export type FeaturedPromoItemPlace = Pick<
  FeaturedPromoItem,
  'scheduleOn' | 'trainingCenterPkid' | 'slot'
>;

type SavedContent = Omit<FeaturedPromoItemContent, 'promoCode'>;
export type FeaturedPromoItemCreateRequest = FeaturedPromoItemPlace & SavedContent;
export type FeaturedPromoItemUpdateRequest = { pkid: number } & SavedContent;

export interface FeaturedPromoItemQuery {
  trainingCenterPkid: number;
  /** Any date (`yyyy-MM-dd`) in the Monday-to-Sunday week. */
  weekOf: string;
}
