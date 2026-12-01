

const freeze = (obj) => Object.freeze(obj);

export const ITEM_CATEGORY = freeze({
  ELECTRONICS: 'electronics',
  PHONE: 'phone',
  BAGS: 'bags',
  IDS_WALLETS: 'ids_wallets',
  KEYS: 'keys',
  BOOKS: 'books',
  CLOTHING: 'clothing',
  BOTTLES: 'bottles',
  LAB_EQUIPMENT: 'lab_equipment',
  OTHER: 'other',
});

export const ITEM_CATEGORY_LABEL = freeze({
  [ITEM_CATEGORY.ELECTRONICS]: 'Electronics',
  [ITEM_CATEGORY.PHONE]: 'Phones',
  [ITEM_CATEGORY.BAGS]: 'Bags & backpacks',
  [ITEM_CATEGORY.IDS_WALLETS]: 'IDs & wallets',
  [ITEM_CATEGORY.KEYS]: 'Keys',
  [ITEM_CATEGORY.BOOKS]: 'Books & stationery',
  [ITEM_CATEGORY.CLOTHING]: 'Clothing',
  [ITEM_CATEGORY.BOTTLES]: 'Bottles & drinkware',
  [ITEM_CATEGORY.LAB_EQUIPMENT]: 'Lab equipment',
  [ITEM_CATEGORY.OTHER]: 'Other',
});

export const CAMPUS_BUILDINGS = freeze([
  'Main Academic Complex',
  'Engineering Sciences Building',
  'University Library',
  'Student Center & Cafeteria',
  'Athletic Gymnasium',
]);

export function categoryLabel(value) {
  if (!value) return 'Uncategorized';
  return ITEM_CATEGORY_LABEL[value] || value.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}
