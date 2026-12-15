export interface PublishStatus {
  pkid: number;
  description: string;
  isDraft: boolean;
  isPublished: boolean;
  isDiscontinued: boolean;
}

/** Every column is writable; `pkid` is chosen when adding and identifies the row when editing. */
export type PublishStatusRequest = PublishStatus;

export interface PublishStatusQuery {
  keyword: string | null;
  isDraft: boolean | null;
  isPublished: boolean | null;
  isDiscontinued: boolean | null;
}

export interface PublishStatusLookup {
  pkid: number;
  description: string;
}
