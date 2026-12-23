import React, { useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { setStudentId, setStudentIdVerified } from '../../api/services/usersService';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import { fieldClass, labelClass } from '../../components/ui/styles';
import { validateStudentId } from '../auth/validation';

const VERIFY = 'verify';
const UNVERIFY = 'unverify';
const CHANGE = 'change';
const FREE = 'free';

/** Verify, correct or free one account's student ID. Mount it only while open, so each use starts fresh. */
export default function StudentIdDialog({ user, name, onDone, onCancel }) {
  const id = useId();
  const actions = [
    user.student_id && (user.student_id_verified_at ? [UNVERIFY, 'Mark as not verified'] : [VERIFY, 'I compared the physical card: name, photo and number match']),
    [CHANGE, user.student_id ? 'Correct the number' : 'Add the number from the card'],
    user.student_id && [FREE, 'Free this number (it belongs to someone else)'],
  ].filter(Boolean);
  const [action, setAction] = useState(null);
  const [number, setNumber] = useState('');
  const [invalid, setInvalid] = useState(null);

  const mutation = useMutation({
    mutationFn: () => {
      if (action === CHANGE) return setStudentId(user.id, number.trim());
      if (action === FREE) return setStudentId(user.id, null);
      return setStudentIdVerified(user.id, action === VERIFY);
    },
    onSuccess: () => {
      const text = {
        [VERIFY]: `${name}'s student ID is verified.`,
        [UNVERIFY]: `${name}'s student ID is no longer marked as verified.`,
        [CHANGE]: `${name}'s student ID was updated. It still needs to be verified.`,
        [FREE]: `Student ID ${user.student_id} is free. Its owner can register now.`,
      };
      onDone(text[action]);
    },
  });

  const confirm = () => {
    const problem = action === CHANGE ? validateStudentId(number) : null;
    setInvalid(problem || null);
    if (!problem) mutation.mutate();
  };

  return (
    <ConfirmDialog
      open
      title={`Student ID of ${name}`}
      confirmLabel="Save"
      tone={action === FREE ? 'danger' : 'primary'}
      busy={mutation.isPending}
      confirmDisabled={!action}
      onConfirm={confirm}
      onCancel={onCancel}
    >
      <p>
        On file: <strong className="font-mono">{user.student_id || 'none'}</strong>
      </p>
      <fieldset className="space-y-2">
        <legend className="sr-only">What to do</legend>
        {actions.map(([value, label]) => (
          <label key={value} className="flex items-start gap-3 rounded-lg border border-slate-300 bg-white p-3 text-slate-800">
            <input type="radio" name={`${id}-action`} checked={action === value} onChange={() => setAction(value)} className="mt-0.5 h-4 w-4" />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      {action === CHANGE && (
        <div>
          <label htmlFor={`${id}-number`} className={labelClass}>
            Student ID on the card
          </label>
          <input
            id={`${id}-number`}
            inputMode="numeric"
            autoComplete="off"
            maxLength={10}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            aria-invalid={Boolean(invalid)}
            className={fieldClass}
          />
        </div>
      )}
      {(action === CHANGE || action === FREE) && (
        <p className="font-semibold text-amber-800">
          {action === FREE
            ? 'This person can then sign in with their email only. Deactivate the account too if it is fake.'
            : 'This person signs in with the new number (or their email) from now on.'}
        </p>
      )}
      <FormError error={mutation.error} message={invalid} />
    </ConfirmDialog>
  );
}
