// src/components/PostForm.jsx: shared by NewPostPage and EditPostPage.
//
// Validation errors come from the SERVER (zod in postService, step 4) as:
//   CombinedGraphQLErrors {
//     errors: [{ message: "Invalid input",
//                extensions: { code: "BAD_USER_INPUT",
//                              fieldErrors: { title: ["Title must be at least 3 characters"],
//                                             tags:  ["At most 5 tags"] } } }] }
// Apollo Client 4: CombinedGraphQLErrors.is(error) tells GraphQL errors (the server
// answered) apart from network errors (no answer); describeError() reads fieldErrors.
import { useState } from 'react';
import { ErrorMessage } from './ErrorMessage.jsx';
import { describeError } from '../services/describeError.js';

const toTagList = (text) =>
  text
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

export function PostForm({ initial, submitLabel, onSubmit, showStatus = true }) {
  const [form, setForm] = useState({
    title: initial?.title ?? '',
    body: initial?.body ?? '',
    tags: (initial?.tags ?? []).join(', '),
    status: initial?.status ?? 'DRAFT',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const { fieldErrors, code } = error ? describeError(error) : { fieldErrors: {} };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // The server is the judge (no client-side copy of the rules to drift out of sync).
      await onSubmit({ title: form.title, body: form.body, tags: toTagList(form.tags), status: form.status });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const fieldError = (field) =>
    fieldErrors[field] && (
      <span className="field-error" id={`${field}-error`}>
        {fieldErrors[field].join(' ')}
      </span>
    );

  return (
    <form className="card form form--wide" onSubmit={submit} noValidate>
      <label>
        Title
        <input value={form.title} onChange={set('title')} aria-invalid={Boolean(fieldErrors.title)} aria-describedby="title-error" />
        {fieldError('title')}
      </label>
      <label>
        Body
        <textarea rows={10} value={form.body} onChange={set('body')} aria-invalid={Boolean(fieldErrors.body)} aria-describedby="body-error" />
        {fieldError('body')}
      </label>
      <label>
        Tags <span className="muted">(comma-separated, at most 5)</span>
        <input value={form.tags} onChange={set('tags')} placeholder="graphql, react" aria-invalid={Boolean(fieldErrors.tags)} aria-describedby="tags-error" />
        {fieldError('tags')}
      </label>
      {showStatus && (
        <label className="form__inline">
          <input
            type="checkbox"
            checked={form.status === 'PUBLISHED'}
            onChange={(e) => setForm({ ...form, status: e.target.checked ? 'PUBLISHED' : 'DRAFT' })}
          />
          Publish now (otherwise it stays a draft only you can see)
        </label>
      )}
      {/* Field errors are shown under their inputs; show the box only for other errors. */}
      {error && code !== 'BAD_USER_INPUT' && <ErrorMessage error={error} title="Couldn't save" />}
      {code === 'BAD_USER_INPUT' && <p className="field-error">Please fix the highlighted fields.</p>}
      <button className="button" type="submit" disabled={busy}>
        {busy ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}
