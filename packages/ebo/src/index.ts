// Enroll on behalf of (EBO): a rep signs up a new customer under a sponsor from their downline.
// The dashboard never writes to ByDesign: it checks the sponsor and builds the store enrollment link.
// Framework-free: the app's routes build the scope from the session and map results to HTTP.

export { authorizeEbo, searchSponsors, type AuthorizedSponsor, type EboAuthorization, type EboRefusal, type SponsorStatusCheck } from "./authorize";
export { eboConfig, enrollmentBaseUrl, enrollTargetFor, type EboConfig, type EnrollLinkStyle, type EnrollTarget } from "./config";
export { validateCustomer, type CustomerFieldError, type CustomerValidation, type EboCustomer, type EboCustomerAddress } from "./customer";
export {
  defaultFormatter,
  formatAddress,
  formatterRegistry,
  type FormattedAddress,
  type FormatterRegistry,
  type MarketFormatter,
} from "./formatters";
export { buildEnrollLink, enrollAppParams, enrollParams, EBO_LINK_TYPE, type EnrollLinkInput } from "./links";
export { enrollOnBehalf, type EnrollDeps, type EnrollRequest, type EnrollResult } from "./enroll";
export { CN_PROVINCE_CODES, cnFormatter, cnMobilePhone, cnProvinceCode } from "./markets/cn";
