import { ITEM_STATUS } from '../../../constants/enums.js';

const ADMIN_ID = 'b7d93c20-5e1a-4f6b-8d2c-91a4e6f0c3b8';
const STUDENT_A_ID = '2f4b1d8a-6f8b-449d-b0ae-fd6d2d2f8d53';

const uuid = (prefix, n) => `${prefix}-${String(n).padStart(4, '0')}-4${String(n).padStart(3, '0')}-8a1c-${String(n * 7919).padStart(12, '0')}`;
const itemId = (n) => uuid('d88cfe3b', n);
const photoId = (n, k) => uuid(`a4cf${String(k).padStart(4, '0')}`, n);

const L = {
  MAIN: 'Main Academic Complex',
  ENG: 'Engineering Sciences Building',
  LIB: 'University Library',
  SC: 'Student Center & Cafeteria',
  GYM: 'Athletic Gymnasium',
};

const ROWS = [
  ['Black Smartphone', 'phone', 'Room 304', L.ENG, 'Black smartphone in a clear case, cracked screen protector.', ITEM_STATUS.ACTIVE, 2],
  ['MacBook Air 13"', 'electronics', '2nd floor study carrels', L.LIB, 'Space gray laptop inside a gray neoprene sleeve.', ITEM_STATUS.ACTIVE, 3],
  ['Wireless Earbuds Case', 'electronics', 'Food court', L.SC, 'White charging case, no earbuds inside.', ITEM_STATUS.ACTIVE, 1],
  ['Blue Hydro Flask', 'bottles', 'Bleachers', L.GYM, '32 oz navy bottle with stickers on the side.', ITEM_STATUS.ACTIVE, 1],
  ['Student ID Card', 'ids_wallets', 'Registrar window', L.MAIN, 'Campus ID card. Name and number withheld; prove ownership at the desk.', ITEM_STATUS.ACTIVE, 0],
  ['Brown Leather Wallet', 'ids_wallets', 'Lobby', L.LIB, 'Bifold wallet. Contents withheld for verification.', ITEM_STATUS.ACTIVE, 1],
  ['Car Keys with Red Fob', 'keys', 'Parking entrance', L.GYM, 'Toyota key with a red lanyard and two small keys.', ITEM_STATUS.ACTIVE, 1],
  ['Dorm Key Ring', 'keys', 'Room 112', L.MAIN, 'Three brass keys on a carabiner.', ITEM_STATUS.ACTIVE, 0],
  ['Calculus Textbook', 'books', 'Room 210', L.MAIN, 'Stewart Calculus 8th edition, name written inside cover.', ITEM_STATUS.ACTIVE, 1],
  ['Scientific Calculator', 'electronics', 'Lab 2B', L.ENG, 'Casio fx-991ES with a hard cover.', ITEM_STATUS.ACTIVE, 1],
  ['Gray Hoodie', 'clothing', 'Locker room', L.GYM, 'University hoodie, size M.', ITEM_STATUS.ACTIVE, 2],
  ['Black Backpack', 'bags', 'Table 14', L.SC, 'Black backpack with a laptop compartment and a keychain.', ITEM_STATUS.ACTIVE, 2],
  ['Umbrella', 'other', 'Main entrance', L.LIB, 'Compact black folding umbrella.', ITEM_STATUS.ACTIVE, 0],
  ['Reading Glasses', 'other', 'Room 405', L.ENG, 'Tortoiseshell frames in a blue case.', ITEM_STATUS.ACTIVE, 1],
  ['Notebook Bundle', 'books', 'Quiet room', L.LIB, 'Three spiral notebooks held with a rubber band.', ITEM_STATUS.ACTIVE, 0],
  ['Tumbler with Straw', 'bottles', 'Counter', L.SC, 'Pink stainless tumbler.', ITEM_STATUS.ACTIVE, 1],
  ['USB-C Charger', 'electronics', 'Room 101', L.MAIN, '65W white charger with cable.', ITEM_STATUS.ACTIVE, 1],
  ['Running Shoes', 'clothing', 'Track bench', L.GYM, 'Pair of white running shoes, size 9.', ITEM_STATUS.ACTIVE, 1],
  ['Tote Bag', 'bags', 'Printing station', L.LIB, 'Canvas tote with a bookstore logo.', ITEM_STATUS.ACTIVE, 1],
  ['Lab Goggles', 'lab_equipment', 'Chem lab', L.ENG, 'Clear safety goggles with an elastic strap.', ITEM_STATUS.ACTIVE, 0],
  ['Tablet in Folio Case', 'electronics', 'Room 220', L.ENG, 'Tablet in a green folio case.', ITEM_STATUS.ACTIVE, 2],
  ['Silver Bracelet', 'other', 'Restroom', L.SC, 'Thin silver chain bracelet.', ITEM_STATUS.ACTIVE, 1],
  ['Red Smartphone', 'phone', 'Room 118', L.MAIN, 'Red phone with a wallet case.', ITEM_STATUS.CLAIMED, 1],
  ['Bike Lock Key', 'keys', 'Bike rack', L.GYM, 'Single small key on a ring.', ITEM_STATUS.RESOLVED, 0],
  ['Old Lunchbox', 'other', 'Table 3', L.SC, 'Unclaimed after the retention period.', ITEM_STATUS.ARCHIVED, 0],
];

const COLORS = ['#2563eb', '#0d9488', '#7c3aed', '#db2777', '#ea580c', '#475569'];

function isoDaysAgo(days, hour = 10) {
  const d = new Date(Date.UTC(2026, 10, 28, hour, 0, 0));
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString();
}

export function seedItems() {
  const items = [];
  const photos = [];
  ROWS.forEach(([title, category, spot, building, description, status, photoCount], index) => {
    const n = index + 1;
    const id = itemId(n);
    const createdAt = isoDaysAgo(n, 9);
    items.push({
      id,
      reported_by_user_id: n % 3 === 0 ? STUDENT_A_ID : ADMIN_ID,
      category,
      title,
      description,
      item_status: status,
      location_found_or_lost: `${building}, ${spot}`,
      found_date: createdAt.slice(0, 10),
      lost_date: null,
      created_at: createdAt,
      updated_at: isoDaysAgo(n, 11),
      resolved_at: status === ITEM_STATUS.RESOLVED ? isoDaysAgo(0) : null,
      resolved_by_user_id: status === ITEM_STATUS.RESOLVED ? ADMIN_ID : null,
      deleted_at: null,
    });
    for (let k = 0; k < photoCount; k += 1) {
      const pid = photoId(n, k + 1);
      photos.push({
        id: pid,
        item_id: id,
        report_id: null,
        s3_object_key: `items/${id}/photos/${pid}.svg`,
        original_filename: `photo-${k + 1}.jpg`,
        mime_type: 'image/jpeg',
        file_size_bytes: 150000 + n * 1000 + k,
        uploaded_at: createdAt,
        is_primary: k === 0,
        mock_color: COLORS[(n + k) % COLORS.length],
        mock_label: `${title} (${k + 1}/${photoCount})`,
      });
    }
  });
  return { items, item_photos: photos };
}
