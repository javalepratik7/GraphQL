// src/components/CommentForm.jsx
// The comment appears INSTANTLY (optimistic, greyed with a temp id), then turns
// normal when the server answers with the real id. See useCommentMutations.js.
import { useState } from 'react';
import { useCommentMutations } from '../hooks/useCommentMutations.js';
import { describeError } from '../services/describeError.js';

export function CommentForm({ postId }) {
  const { addComment } = useCommentMutations(postId);
  const [body, setBody] = useState('');
  const [error, setError] = useState(null);

  const submit = (event) => {
    event.preventDefault();
    if (!body.trim()) return;
    const sent = body;
    setBody(''); // clear at once: the comment is already on screen (optimistic)
    setError(null);
    addComment(sent).catch((err) => {
      setBody(sent); // give the text back so nothing is lost
      setError(err);
    });
  };

  return (
    <form className="comment-form" onSubmit={submit}>
      <textarea
        rows={3}
        placeholder="Write a comment…"
        aria-label="Comment"
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      {error && <span className="field-error">{describeError(error).message}</span>}
      <button className="button" type="submit" disabled={!body.trim()}>
        Comment
      </button>
    </form>
  );
}
