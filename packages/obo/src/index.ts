// Order on behalf of (OBO): a rep orders in the store for someone in their downline.
// Framework-free: the app's routes read the session and map results to HTTP.

export { authorizeObo, isBlockedStatus, normalizeStatus, type AuthorizeOptions, type DownlineLookup, type OboAuthorization, type OboMember, type OboRefusal } from "./authorize";
export { readOboAttributes, type NoteAttribute, type OboAttributeResult, type OboAttributes, type OboType } from "./attributes";
export { DEFAULT_ATTRIBUTE_NAMES, marketUrls, oboConfig, oboTreeRule, storeUrlFor, type OboAttributeNames, type OboConfig, type TreeRule } from "./config";
export {
  ADDRESS_PARAMS,
  e164Phone,
  fullName,
  identityParams,
  orderParams,
  storeUrl,
  type Payer,
  type PhoneNormalizer,
  type Recipient,
  type StoreAddress,
} from "./links";
export { OBO_REP_SOURCE, placedForMe, placedForOthers, summarizePlacedOrder, type PlacedForMe, type PlacedOrderSummary } from "./orders";
export { oboAttribution, withOboAttribution, type AttributingStore, type OboAttributionOptions, type OboOrderLike, type RepAttribution } from "./intake";
export { recipientOptions, type RecipientDeps, type RecipientOption, type RecipientProfile, type RecipientResult } from "./recipients";
export { attributeOboOrder, secretMatches, validateObo, type OboValidation, type OboValidationInput, type ValidateDeps } from "./validate";
