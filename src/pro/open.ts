/* Going into Pro from a post, and making the post's design again. */
import { useThread } from '../social/store';
import type { Post, Thread } from '../social/types';
import { docFromPost } from './fromPost';
import type { ProDoc } from './model';
import { docOfPost, usePro } from './store';
import { withLoader } from '../ui/Loader';

/** Open a post's design in Pro: the one made before, or a new one from the post. */
export async function openInPro(thread: Thread, post: Post, index: number): Promise<void> {
  const had = docOfPost(post.id);
  if (had) usePro.getState().open(had.id);
  /* every part of the card made into a layer: a moment for a big card */
  else usePro.getState().add(await withLoader('Opening the card in Pro, every part as a layer', () => docFromPost(thread, post, index)));
  useThread.getState().setMode('pro');
}

/** Make the post's design again, in place of the Pro one (its own undo step). */
export async function startAgain(doc: ProDoc): Promise<boolean> {
  const id = doc.from?.postId;
  if (!id) return false;
  const st = useThread.getState();
  for (const t of [st.category === 'posts' ? st.thread : st.lists.posts, st.category === 'thread' ? st.thread : st.lists.thread]) {
    const i = t.posts.findIndex(p => p.id === id);
    if (i < 0) continue;
    const fresh = await docFromPost(t, t.posts[i]!, i);
    usePro.getState().change(d => ({ ...fresh, id: d.id, created: d.created }));
    usePro.getState().select([]);
    return true;
  }
  return false;
}

