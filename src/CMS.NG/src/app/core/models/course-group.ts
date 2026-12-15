export interface CourseGroup {
  pkid: number;
  description: string;
  /** Number of courses in the group. */
  courseCount: number;
  /** Number of partner course groups that use the group. */
  partnerCourseGroupCount: number;
}

/** `pkid` is ignored on create, where the database assigns it, and identifies the group on update. */
export interface CourseGroupRequest {
  pkid: number;
  description: string;
}

export interface CourseGroupQuery {
  keyword: string | null;
}

export interface CourseGroupLookup {
  pkid: number;
  description: string;
}
