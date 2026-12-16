/* A suggested look drawn as the post it would be: the meeting window's
   previews and a post's Design step. Pictures a design needs come from the
   brand kit's samples, as in the gallery. */
import { useMemo } from 'react';
import { withSamples } from '../gallery/Gallery';
import type { CardSize } from '../social/layout';
import { CardView } from '../social/ThreadTool';
import type { Thread } from '../social/types';
import { type Look, postOfLook } from './look';

export function LookCard({ look, title, width, size = 'portrait' }: { look: Look; title: string; width: number; size?: CardSize }) {
  const post = useMemo(() => withSamples(postOfLook(look, title)), [look, title]);
  const thread = useMemo<Thread>(() => ({ kind: 'posts', ground: 'dark', size, numberText: false, numberCards: false, posts: [post] }), [post, size]);
  return <CardView thread={thread} post={post} index={0} width={width} />;
}
