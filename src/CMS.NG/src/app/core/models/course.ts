import { CourseGroupLookup } from './course-group';
import { PartnerLookup } from './partner';
import { PublishStatusLookup } from './publish-status';

/** A course as the list shows it. Dates are `yyyy-MM-dd`. */
export interface CourseListItem {
  pkid: number;
  displayOrder: number;
  courseId: string;
  prodCourseId: string;
  title: string;
  partner: PartnerLookup;
  courseGroup: CourseGroupLookup | null;
  publishStatus: PublishStatusLookup;
  scheduleOn: string;
  scheduleOff: string;
  hour: number;
  listPrice: number;
  learningCredit: number;
  canRepeat: boolean;
}

export interface Course extends CourseListItem {
  officialTitle: string | null;
  friendlyUrl: string;
  material: string | null;
  objective: string | null;
  target: string | null;
  prerequisites: string | null;
  outline: string | null;
  towardCertOrExam: string | null;
  note: string | null;
  otherInfo: string | null;
  certifications: CertificationLookup[];
  jobCategories: JobCategoryLookup[];
  /** Rows in CourseFAQ, CourseRelatedLink and HotCourse; any of them blocks deleting the course. */
  faqCount: number;
  relatedLinkCount: number;
  hotCourseCount: number;
}

/** `pkid` is ignored on create, where the database assigns it, and identifies the course on update. */
export interface CourseRequest {
  pkid: number;
  title: string;
  officialTitle: string | null;
  courseId: string;
  prodCourseId: string;
  friendlyUrl: string;
  displayOrder: number;
  partnerPkid: number;
  courseGroupPkid: number | null;
  publishStatusPkid: number;
  scheduleOn: string;
  scheduleOff: string;
  hour: number;
  listPrice: number;
  learningCredit: number;
  canRepeat: boolean;
  material: string | null;
  objective: string | null;
  target: string | null;
  prerequisites: string | null;
  outline: string | null;
  towardCertOrExam: string | null;
  note: string | null;
  otherInfo: string | null;
  certificationPkids: number[];
  jobCategoryPkids: number[];
}

export interface CourseQuery {
  keyword: string | null;
  partnerPkid: number | null;
  courseGroupPkid: number | null;
  publishStatusPkid: number | null;
  scheduleOnFrom: string | null;
  scheduleOnTo: string | null;
  scheduleOffFrom: string | null;
  scheduleOffTo: string | null;
  canRepeat: boolean | null;
}

export interface CertificationLookup {
  pkid: number;
  title: string;
  partnerName: string;
}

export interface JobCategoryLookup {
  pkid: number;
  description: string;
}
