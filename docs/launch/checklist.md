# Pre-launch checklist

Not complete. Lines marked Open, the production smoke test, and the manual checks remain.

## Release tasks

| Release | Task | State | Proof |
|---|---|---|---|
| 1 | Legal basics decided | Done | `DECISIONS.md` |
| 1 | Data retention and sweepers | Done | `AccountRetentionIntegrationTest`, `TokenRetentionIntegrationTest`, `RetentionConfigurationValidationTest` |
| 1 | Account deletion and export complete | Done | `UserAccountDeletionIntegrationTest`, `PersonalDataExportIntegrationTest` |
| 1 | Deletion, export and retention follow-ups | Done | `UserAccountDeletionIntegrationTest`, `PlaylistMembershipLifecycleIntegrationTest` |
| 1 | Cookie and storage audit | Done | `docs/legal/privacy-policy.md` |
| 1 | Copyright and takedown route | Done | `/copyright`, `ContentReportEndpointIntegrationTest` |
| 1 | YouTube API Services review | Done | `ARCHITECTURE.md`, compliance checklist |
| 1 | Audio relay decision | Done | `DECISIONS.md` |
| 1 | Credits and licences | Done | `/credits`, `credits/page.test.tsx` |
| 2 | Shared public footer | Done | `public-footer.test.tsx` |
| 2 | Contact page | Done | `/contact`, `contact/page.test.tsx` |
| 2 | About page | Done | `/about`, `about/page.test.tsx` |
| 2 | 404 and error pages | Done | `not-found.test.tsx`, `error-boundaries.test.tsx` |
| 2 | SEO metadata | Done | `seo-metadata.test.ts` |
| 2 | Sitemap and robots | Done | `robots-and-sitemap.test.ts` |
| 2 | Share images | Done | `share-images.test.ts` |
| 2 | Favicon and app icons | Done | `manifest-and-icons.test.ts` |
| 2 | Public domain and mailbox (owner) | Open | console screenshot |
| 2 | Email content | Done | `ARCHITECTURE.md` and the email tests under `backend/src/test` |
| 3 | CORS limited to the site | Done | `CorsIntegrationTest` |
| 3 | Rate limiting | Done | `RateLimitingReviewIntegrationTest`, `AuthRateLimitIntegrationTest` |
| 3 | Auth and playlist access | Done | `AuthHardeningFlowIntegrationTest` |
| 3 | Input validation | Done | the DTO validation and body limit tests under `backend/src/test` |
| 3 | Secrets handling | Done | `DEV_SETUP.md`, production secrets |
| 3 | Dependency and code scans | Done | `security-checks.yml` |
| 3 | CodeQL triage | Done | code scanning page |
| 3 | Required security checks and Dependabot (owner) | Open | branch protection screenshot |
| 3 | Security headers | Done | `SecurityHeadersTest`, `security-headers.test.ts`; online scanner result open |
| 3 | WebSocket security | Done | `WebSocketSecurityIntegrationTest` |
| 3 | Moderation, suspension, chat mute | Done | `ContentReportServiceTest`, `AccountSuspensionIntegrationTest` |
| 3 | Admin two-factor and audit log | Done | `AdminAuditControllerTest`, `AdminAuditServiceTest` |
| 3 | ZAP baseline scan | Open | report summary in a pull request |
| 3 | Backup restore sign-off (owner) | Open | restore rehearsal record |
| 4 | Alert rules and uptime monitor | Open | rule and check screenshots |
| 4 | Error tracking end to end | Open | one issue per service in Sentry with release and readable stack |
| 4 | Log hygiene and retention | Done | `LogRedactorTest`, `JsonLineEncoderTest` |
| 4 | Model spend ceiling | Done | `LlmSpendGuardTest`; provider caps are an owner step |
| 4 | Signup spike switch | Done | `RegistrationGateTest`, `AuthControllerRegistrationTest` |
| 4 | Incident runbook | Open | `RUNBOOK.md` after the rollback rehearsal and alerts |
| 4 | Public status page decision | Done | none wanted |
| 5 | Mobile scope decision | Done | `DECISIONS.md` |
| 5 | Phone notice for remote games | Done | `phone-remote-notice.test.tsx` |
| 5 | Onboarding | Done | `how-to-play.test.tsx`, `first-run-how-to-play.test.tsx` |
| 5 | Empty, loading and error states | Done | page tests under `frontend/app` |
| 5 | Accessibility pass | Open | full game keyboard walkthrough and screen reader pass |
| 5 | Performance budget | Done | `npm run check:bundle` |
| 5 | Browser support notice | Done | `browser-support-notice.test.tsx` |

## Production smoke test

Run after the launch deploy and record the date and result.

- [ ] Health, HTTPS API, WebSocket handshake, login redirect, and core to AI: `scripts/smoke-test-production.sh` with an admin `AUTH_TOKEN`
- [ ] Sign up, verify by email, and log in
- [ ] Import a playlist
- [ ] Full two-device game with voice, from lobby to results
- [ ] DJ audio in a remote game on an allowlisted account

## Manual checks

- [ ] Landing page on a phone
- [ ] Final read-through of the privacy policy, terms, and copyright page
- [ ] Database dump taken ([RUNBOOK.md](../RUNBOOK.md))
- [ ] Alerts and uptime checks active
