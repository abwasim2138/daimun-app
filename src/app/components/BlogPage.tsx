import { useCallback, useEffect } from 'react';
import { ArrowLeft, Share2, MapPin, Ban, Info, ChevronRight, Clock } from 'lucide-react';
import { navigate } from '../utils/router';
import { SITE_URL } from '../utils/api';
import { BLOG_POSTS, formatPostDate, inlineParts, postBySlug, postsNewestFirst, type Block, type BlogPost } from '../content/blog';

/** Text with [links](...): internal ones navigate in-app, external ones open in a new tab */
function Rich({ text }: { text: string }) {
  return (
    <>
      {inlineParts(text).map((part, i) => {
        if (!('href' in part)) return <span key={i}>{part.text}</span>;
        const internal = part.href.startsWith('/');
        return (
          <a
            key={i}
            href={part.href}
            onClick={internal ? (e) => { e.preventDefault(); navigate(part.href); window.scrollTo(0, 0); } : undefined}
            target={internal ? undefined : '_blank'}
            rel={internal ? undefined : 'noopener noreferrer'}
            className="text-emerald-700 dark:text-emerald-400 underline decoration-emerald-700/30 dark:decoration-emerald-400/30 underline-offset-2 hover:decoration-current"
          >
            {part.text}
          </a>
        );
      })}
    </>
  );
}

function BlockView({ block }: { block: Block }) {
  if ('p' in block) return <p className="text-[16px] leading-[1.7] text-gray-700 dark:text-white/75"><Rich text={block.p} /></p>;
  if ('list' in block) {
    return (
      <ul className="space-y-2.5">
        {block.list.map((item, i) => (
          <li key={i} className="flex gap-3 text-[16px] leading-[1.65] text-gray-700 dark:text-white/75">
            <span className="mt-[0.7em] w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 flex-shrink-0" aria-hidden="true" />
            <span><Rich text={item} /></span>
          </li>
        ))}
      </ul>
    );
  }
  if ('note' in block) {
    return (
      <div className="flex gap-3 rounded-xl bg-amber-50 dark:bg-amber-400/[0.08] border border-amber-200/70 dark:border-amber-400/20 px-4 py-3">
        <Info className="w-4 h-4 mt-1 flex-shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="text-[15px] leading-[1.6] text-amber-900 dark:text-amber-100/85"><Rich text={block.note} /></p>
      </div>
    );
  }
  return (
    <ul className="space-y-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-400/[0.06] border border-rose-200/60 dark:border-rose-400/15 px-4 py-3.5">
      {block.avoid.map((item, i) => (
        <li key={i} className="flex gap-3 text-[15px] leading-[1.6] text-gray-700 dark:text-white/75">
          <Ban className="w-4 h-4 mt-[3px] flex-shrink-0 text-rose-500 dark:text-rose-400" aria-hidden="true" />
          <span><Rich text={item} /></span>
        </li>
      ))}
    </ul>
  );
}

function Header({ label, onBack, onShare }: { label: string; onBack: () => void; onShare?: () => void }) {
  return (
    <div className="bg-white/80 dark:bg-black/80 border-b border-gray-200/50 dark:border-white/[0.06] sticky top-0 z-20 backdrop-blur-xl">
      <div className="max-w-2xl mx-auto px-5 py-3 flex items-center justify-between">
        <button onClick={onBack} className="flex items-center gap-2 text-gray-600 dark:text-white/60 hover:text-gray-900 dark:hover:text-white transition-colors -ml-1 p-1">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-sm">Back</span>
        </button>
        <span className="text-sm text-gray-400 dark:text-white/40">{label}</span>
        {onShare ? (
          <button onClick={onShare} aria-label="Share this post" className="p-2 -mr-1 text-gray-400 dark:text-white/40 hover:text-gray-700 dark:hover:text-white/70 transition-colors rounded-lg hover:bg-black/[0.04] dark:hover:bg-white/[0.06]">
            <Share2 className="w-4 h-4" />
          </button>
        ) : <span className="w-8" />}
      </div>
    </div>
  );
}

function PostView({ post }: { post: BlogPost }) {
  useEffect(() => { document.title = `${post.seoTitle} | Daimun`; }, [post]);
  const share = useCallback(async () => {
    const url = `${SITE_URL}/blog/${post.slug}`;
    if (navigator.share) { try { await navigator.share({ title: post.title, text: post.description, url }); } catch { /* cancelled */ } }
    else { try { await navigator.clipboard.writeText(url); } catch { /* ignore */ } }
  }, [post]);
  const others = postsNewestFirst().filter((p) => p.slug !== post.slug).slice(0, 3);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#0a0a0a]">
      <Header label="Blog" onBack={() => { navigate('/blog'); window.scrollTo(0, 0); }} onShare={share} />
      <article className="max-w-2xl mx-auto px-5 pt-8 pb-16">
        <div className="flex items-center gap-2 text-[12px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400 font-semibold">
          <MapPin className="w-3.5 h-3.5" /> Tampa Bay &amp; Orlando
        </div>
        <h1 className="mt-2 text-[28px] sm:text-[34px] leading-[1.15] font-bold tracking-tight text-gray-900 dark:text-white">{post.title}</h1>
        <div className="mt-3 flex items-center gap-2 text-[13px] text-gray-500 dark:text-white/45">
          <time dateTime={post.updated ?? post.published}>{formatPostDate(post.updated ?? post.published)}</time>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{post.readMinutes} min read</span>
        </div>

        <div className="mt-6 space-y-4">
          {post.intro.map((p, i) => (
            <p key={i} className={`leading-[1.7] ${i === 0 ? 'text-[17px] text-gray-800 dark:text-white/85' : 'text-[16px] text-gray-700 dark:text-white/75'}`}><Rich text={p} /></p>
          ))}
        </div>

        {post.sections.map((s, i) => (
          <section key={i} className="mt-9">
            <h2 className="text-[20px] font-bold tracking-tight text-gray-900 dark:text-white mb-3">{s.heading}</h2>
            <div className="space-y-3.5">{s.blocks.map((b, j) => <BlockView key={j} block={b} />)}</div>
          </section>
        ))}

        <a
          href="/"
          onClick={(e) => { e.preventDefault(); navigate('/'); window.scrollTo(0, 0); }}
          className="mt-10 flex items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-4 text-white shadow-sm active:scale-[0.99] transition-transform"
        >
          <div>
            <div className="text-[16px] font-semibold">Find the closest masjid</div>
            <div className="text-[13px] text-white/80">Today’s iqama times across Tampa Bay &amp; Orlando</div>
          </div>
          <ChevronRight className="w-5 h-5 flex-shrink-0" />
        </a>

        {post.sources.length > 0 && (
          <div className="mt-10 pt-6 border-t border-gray-200 dark:border-white/[0.08]">
            <h2 className="text-[13px] uppercase tracking-wider font-semibold text-gray-400 dark:text-white/35 mb-2">Sources</h2>
            <ul className="space-y-1.5">
              {post.sources.map((s) => (
                <li key={s.url} className="text-[13px]">
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-gray-500 dark:text-white/50 underline underline-offset-2 decoration-gray-300 dark:decoration-white/20 hover:text-gray-800 dark:hover:text-white/80">{s.label}</a>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12px] text-gray-400 dark:text-white/35">Places and policies change. If something here is out of date, tell us through the feedback button on the home page.</p>
          </div>
        )}

        {others.length > 0 && (
          <div className="mt-10">
            <h2 className="text-[13px] uppercase tracking-wider font-semibold text-gray-400 dark:text-white/35 mb-3">More from the blog</h2>
            <PostList posts={others} />
          </div>
        )}
      </article>
    </div>
  );
}

function PostList({ posts }: { posts: BlogPost[] }) {
  return (
    <div className="space-y-3">
      {posts.map((p) => (
        <a
          key={p.slug}
          href={`/blog/${p.slug}`}
          onClick={(e) => { e.preventDefault(); navigate(`/blog/${p.slug}`); window.scrollTo(0, 0); }}
          className="block rounded-2xl bg-white dark:bg-[#1C1C1E] border border-gray-200/60 dark:border-white/[0.06] px-5 py-4 hover:border-emerald-500/40 transition-colors"
        >
          <div className="text-[17px] font-semibold leading-snug text-gray-900 dark:text-white">{p.title}</div>
          <p className="mt-1.5 text-[14px] leading-[1.55] text-gray-500 dark:text-white/50">{p.description}</p>
          <div className="mt-2 text-[12px] text-gray-400 dark:text-white/35">{formatPostDate(p.updated ?? p.published)} · {p.readMinutes} min read</div>
        </a>
      ))}
    </div>
  );
}

export function BlogPage({ slug, onBack }: { slug?: string; onBack: () => void }) {
  const post = slug ? postBySlug(slug) : undefined;
  useEffect(() => { if (!slug) document.title = 'Blog — Tampa Bay & Orlando Muslim Guides | Daimun'; }, [slug]);
  if (post) return <PostView post={post} />;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#0a0a0a]">
      <Header label="Blog" onBack={onBack} />
      <div className="max-w-2xl mx-auto px-5 pt-8 pb-16">
        <h1 className="text-[28px] font-bold tracking-tight text-gray-900 dark:text-white">Blog</h1>
        <p className="mt-2 text-[15px] leading-[1.6] text-gray-500 dark:text-white/50">
          Practical guides for Muslims living in and visiting Tampa Bay and Orlando.
        </p>
        {slug && <p className="mt-6 text-[14px] text-gray-500 dark:text-white/50">That post couldn’t be found. Here’s everything we have:</p>}
        <div className="mt-6"><PostList posts={postsNewestFirst()} /></div>
        {BLOG_POSTS.length === 0 && <p className="text-gray-500">No posts yet.</p>}
      </div>
    </div>
  );
}
