// src/pages/SearchPage.jsx   /search?q=graphql
// search returns a UNION (User | Post | Comment): render by __typename.
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@apollo/client/react';
import { SEARCH } from '../graphql/queries.js';
import { Avatar } from '../components/Avatar.jsx';
import { RoleBadge } from '../components/RoleBadge.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';

function UserResult({ user }) {
  return (
    <Link to={`/users/${user.id}`} className="result result--user">
      <span className="result__type">Person</span>
      <span className="result__line">
        <Avatar user={user} size={28} /> <strong>{user.name}</strong> <RoleBadge role={user.role} />
      </span>
      {user.bio && <span className="muted">{user.bio}</span>}
    </Link>
  );
}

function PostResult({ post }) {
  return (
    <Link to={`/posts/${post.id}`} className="result result--post">
      <span className="result__type">Post{post.status === 'DRAFT' && ' · draft'}</span>
      <strong className="result__title">{post.title}</strong>
      <span className="muted">by {post.author.name}</span>
      <span>{post.excerpt}</span>
    </Link>
  );
}

function CommentResult({ comment }) {
  return (
    <Link to={`/posts/${comment.post.id}`} className="result result--comment">
      <span className="result__type">Comment</span>
      <q>{comment.body}</q>
      <span className="muted">
        {comment.author.name} on “{comment.post.title}”
      </span>
    </Link>
  );
}

const RESULT = { User: UserResult, Post: PostResult, Comment: CommentResult };
const PROP = { User: 'user', Post: 'post', Comment: 'comment' };

export function SearchPage() {
  const [params] = useSearchParams();
  const term = (params.get('q') ?? '').trim();
  const tooShort = term.length < 2;
  const { data, loading, error } = useQuery(SEARCH, { variables: { term }, skip: tooShort });

  return (
    <section>
      <h1 className="page-title">Search{term && <>: “{term}”</>}</h1>
      {tooShort && <p className="muted">Type at least 2 characters in the search box.</p>}
      {loading && <Spinner />}
      <ErrorMessage error={error} title="Search failed" />
      {data && data.search.length === 0 && <p className="muted">Nothing found.</p>}
      <div className="results">
        {data?.search.map((item) => {
          const Result = RESULT[item.__typename];
          return <Result key={`${item.__typename}:${item.id}`} {...{ [PROP[item.__typename]]: item }} />;
        })}
      </div>
    </section>
  );
}
