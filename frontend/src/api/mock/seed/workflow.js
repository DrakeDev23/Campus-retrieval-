import { CLAIM_STATUS, REPORT_STATUS, REPORT_TYPE } from '../../../constants/enums.js';

const STUDENT_A_ID = '2f4b1d8a-6f8b-449d-b0ae-fd6d2d2f8d53';
const STUDENT_B_ID = '8c1e5f3a-2d47-4b9e-9a61-3f0b7c2d9e14';
const ADMIN_ID = 'b7d93c20-5e1a-4f6b-8d2c-91a4e6f0c3b8';

const id = (prefix, n) => `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function seedWorkflow(items) {
  const byTitle = (title) => items.find((i) => i.title === title);
  const macbook = byTitle('MacBook Air 13"');
  const redPhone = byTitle('Red Smartphone');
  const bikeKey = byTitle('Bike Lock Key');

  const reportFound = id('5e0a7b11', 1);
  const reportMissing = id('5e0a7b11', 2);

  const item_reports = [
    {
      id: reportFound,
      user_id: STUDENT_A_ID,
      item_id: null,
      report_type: REPORT_TYPE.FOUND,
      report_status: REPORT_STATUS.PENDING_REVIEW,
      title: 'Graphing Calculator',
      description: 'TI-84 Plus in a black slide case, left on a desk after the evening lab. Initials scratched on the back.',
      location: 'University Library, 3rd floor group study room',
      reported_date: '2026-11-26',
      category: 'electronics',
      created_at: '2026-11-26T14:05:00Z',
      updated_at: '2026-11-26T14:05:00Z',
      reviewed_by_user_id: null,
      reviewed_at: null,
      review_note: null,
      deleted_at: null,
    },
    {
      id: reportMissing,
      user_id: STUDENT_B_ID,
      item_id: null,
      report_type: REPORT_TYPE.MISSING,
      report_status: REPORT_STATUS.PENDING_REVIEW,
      title: 'Navy Rain Jacket',
      description: 'Navy rain jacket with a broken zipper pull, size L. Left on the bleachers after practice.',
      location: 'Athletic Gymnasium, bleachers',
      reported_date: '2026-11-27',
      category: 'clothing',
      created_at: '2026-11-27T18:30:00Z',
      updated_at: '2026-11-27T18:30:00Z',
      reviewed_by_user_id: null,
      reviewed_at: null,
      review_note: null,
      deleted_at: null,
    },
  ];

  const report_photos = [
    {
      id: id('a4cf9001', 1),
      item_id: null,
      report_id: reportFound,
      s3_object_key: `reports/${reportFound}/${id('a4cf9001', 1)}.jpg`,
      original_filename: 'calculator.jpg',
      mime_type: 'image/jpeg',
      file_size_bytes: 284133,
      uploaded_at: '2026-11-26T14:05:00Z',
      is_primary: true,
      mock_color: '#0d9488',
      mock_label: 'Graphing Calculator (report photo)',
    },
  ];

  const claimA = id('c1a1b2c3', 1);
  const claimB = id('c1a1b2c3', 2);
  const claimRedPhone = id('c1a1b2c3', 3);
  const claimBikeKey = id('c1a1b2c3', 4);

  const claim = (claimId, itemId, claimant, status, message, submittedAt, extra = {}) => ({
    id: claimId,
    item_id: itemId,
    claimant_user_id: claimant,
    claim_status: status,
    claim_message: message,
    submitted_at: submittedAt,
    reviewed_by_user_id: null,
    reviewed_at: null,
    review_note: null,
    resolved_at: null,
    deleted_at: null,
    ...extra,
  });

  const claims = [
    claim(
      claimA,
      macbook.id,
      STUDENT_A_ID,
      CLAIM_STATUS.PENDING_REVIEW,
      'It is my laptop. The lid has a small mountain sticker under the sleeve and the lock screen shows a photo of a golden retriever.',
      '2026-11-27T09:12:00Z',
    ),
    claim(
      claimB,
      macbook.id,
      STUDENT_B_ID,
      CLAIM_STATUS.PENDING_REVIEW,
      'I lost a space gray MacBook Air in the library on the 2nd floor. The sleeve has a coffee stain on one corner.',
      '2026-11-27T15:40:00Z',
    ),
    claim(
      claimRedPhone,
      redPhone.id,
      STUDENT_B_ID,
      CLAIM_STATUS.APPROVED,
      'Red phone with a brown wallet case. My library card is in the case slot.',
      '2026-11-25T11:00:00Z',
      {
        reviewed_by_user_id: ADMIN_ID,
        reviewed_at: '2026-11-26T10:00:00Z',
        review_note: 'Library card in the case matches the claimant.',
        resolved_at: '2026-11-26T10:00:00Z',
      },
    ),
    claim(
      claimBikeKey,
      bikeKey.id,
      STUDENT_A_ID,
      CLAIM_STATUS.CLOSED,
      'Small silver key for a blue Kryptonite lock, on a plain steel ring.',
      '2026-11-20T08:30:00Z',
      {
        reviewed_by_user_id: ADMIN_ID,
        reviewed_at: '2026-11-21T09:00:00Z',
        review_note: 'Key opened the lock the student brought.',
        resolved_at: '2026-11-28T10:00:00Z',
      },
    ),
  ];

  let historyN = 0;
  const history = (claimId, previous, next, by, at, note = null) => {
    historyN += 1;
    return {
      id: id('4a5b6c7d', historyN),
      claim_id: claimId,
      previous_status: previous,
      new_status: next,
      changed_by_user_id: by,
      changed_at: at,
      note,
    };
  };

  const claim_status_history = [
    history(claimA, null, CLAIM_STATUS.PENDING_REVIEW, STUDENT_A_ID, '2026-11-27T09:12:00Z'),
    history(claimB, null, CLAIM_STATUS.PENDING_REVIEW, STUDENT_B_ID, '2026-11-27T15:40:00Z'),
    history(claimRedPhone, null, CLAIM_STATUS.PENDING_REVIEW, STUDENT_B_ID, '2026-11-25T11:00:00Z'),
    history(
      claimRedPhone,
      CLAIM_STATUS.PENDING_REVIEW,
      CLAIM_STATUS.APPROVED,
      ADMIN_ID,
      '2026-11-26T10:00:00Z',
      'Library card in the case matches the claimant.',
    ),
    history(claimBikeKey, null, CLAIM_STATUS.PENDING_REVIEW, STUDENT_A_ID, '2026-11-20T08:30:00Z'),
    history(claimBikeKey, CLAIM_STATUS.PENDING_REVIEW, CLAIM_STATUS.APPROVED, ADMIN_ID, '2026-11-21T09:00:00Z', 'Key opened the lock the student brought.'),
    history(claimBikeKey, CLAIM_STATUS.APPROVED, CLAIM_STATUS.CLOSED, ADMIN_ID, '2026-11-28T10:00:00Z', 'Item handed over'),
  ];

  const claim_messages = [
    {
      id: id('7e8f9a0b', 1),
      claim_id: claimRedPhone,
      sender_user_id: ADMIN_ID,
      content: 'Your claim is approved. Bring your student ID to the security desk in the Main Academic Complex.',
      created_at: '2026-11-26T10:05:00Z',
    },
    {
      id: id('7e8f9a0b', 2),
      claim_id: claimRedPhone,
      sender_user_id: STUDENT_B_ID,
      content: 'Thanks! I can come by tomorrow after 2 pm.',
      created_at: '2026-11-26T12:20:00Z',
    },
  ];

  return { item_reports, report_photos, claims, claim_status_history, claim_messages };
}
