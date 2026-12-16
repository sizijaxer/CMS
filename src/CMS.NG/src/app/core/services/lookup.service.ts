import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import { AppUserLookup } from '../models/app-role';
import { AppRoleLookup } from '../models/app-user';
import { CertificationLookup, JobCategoryLookup } from '../models/course';
import { CourseGroupLookup } from '../models/course-group';
import { PromotionLookup, TrainingCenterLookup } from '../models/featured-promo-item';
import { MenuPageLookup } from '../models/menu-item';
import { PartnerLookup } from '../models/partner';
import { PublishStatusLookup } from '../models/publish-status';

@Injectable({ providedIn: 'root' })
export class LookupService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/lookups`;

  getAppRoles(): Observable<AppRoleLookup[]> {
    return this.http.get<AppRoleLookup[]>(`${this.url}/app-roles`);
  }

  getAppUsers(): Observable<AppUserLookup[]> {
    return this.http.get<AppUserLookup[]>(`${this.url}/app-users`);
  }

  /** Every page a menu item can open. */
  getMenuPages(): Observable<MenuPageLookup[]> {
    return this.http.get<MenuPageLookup[]>(`${this.url}/menu-pages`);
  }

  getPublishStatuses(): Observable<PublishStatusLookup[]> {
    return this.http.get<PublishStatusLookup[]>(`${this.url}/publish-statuses`);
  }

  getPartners(): Observable<PartnerLookup[]> {
    return this.http.get<PartnerLookup[]>(`${this.url}/partners`);
  }

  getCourseGroups(): Observable<CourseGroupLookup[]> {
    return this.http.get<CourseGroupLookup[]>(`${this.url}/course-groups`);
  }

  getCertifications(): Observable<CertificationLookup[]> {
    return this.http.get<CertificationLookup[]>(`${this.url}/certifications`);
  }

  getJobCategories(): Observable<JobCategoryLookup[]> {
    return this.http.get<JobCategoryLookup[]>(`${this.url}/job-categories`);
  }

  getTrainingCenters(): Observable<TrainingCenterLookup[]> {
    return this.http.get<TrainingCenterLookup[]>(`${this.url}/training-centers`);
  }

  /** At most 20 promotions whose PromoCode contains the text, an exact match first. */
  getPromotions(promoCode: string): Observable<PromotionLookup[]> {
    // Encoded here: HttpParams leaves "+" as it is, which the server reads as a space.
    const query = `promoCode=${encodeURIComponent(promoCode)}`;
    return this.http.get<PromotionLookup[]>(`${this.url}/promotions?${query}`);
  }
}
