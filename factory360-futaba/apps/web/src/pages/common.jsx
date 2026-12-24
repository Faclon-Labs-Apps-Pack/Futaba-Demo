import React from 'react';
import { useApp, useApi, filterQuery } from '../state.jsx';
import { Blocks } from '../components/blocks.jsx';
export const Loading = ({ text = 'Loading…' }) => <div className="loading">{text}</div>;
export const ErrorBox = ({ error, retry }) => <div className="errbox">Could not load this view: {error.message}. {retry ? <button className="btn g s" onClick={retry}>Try again</button> : null}</div>;
/** Generic screen: fetch a blocks view model for the current page filters and render it. */
export function BlocksPage({ path, page, extra, children }) {
  const { F } = useApp(); const { data, error, loading, reload } = useApi(path, filterQuery(F, page, extra));
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  return <div style={{ display: 'grid', gap: 16, opacity: loading ? .6 : 1, transition: 'opacity .15s' }}>{children?.(data)}<Blocks blocks={data.blocks} /></div>;
}
