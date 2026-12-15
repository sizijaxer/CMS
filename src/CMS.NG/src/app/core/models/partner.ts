export interface Partner {
  pkid: number;
  name: string;
  appKey: string;
  nameOnPartnerMenu: string;
  nameOnCourseDetailPage: string;
  displayOrder: number;
  imageFilename: string | null;
}

/** `pkid` is ignored on create, where the database assigns it, and identifies the partner on update. */
export type PartnerRequest = Partner;

export interface PartnerQuery {
  keyword: string | null;
}

export interface PartnerLookup {
  pkid: number;
  name: string;
}
