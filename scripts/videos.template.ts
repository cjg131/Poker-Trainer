/**
 * Teaching videos from youtube.com/@dnegspoker that the trainer points back to.
 * Generated from the channel's video list (939 uploads, filtered to the
 * strategy, hand-review and how-to-play videos). Titles are Daniel's own.
 * Do not edit by hand: regenerate with scripts/build-video-catalog.py.
 */
export interface Video {
  id: string;
  title: string;
  seconds: number;
  series: string;
  /** Which game the video teaches. 'nlhe' = no-limit hold'em. */
  game: string;
}

export const VIDEOS: Video[] = __VIDEOS__;

export const VIDEO_BY_ID: Record<string, Video> = Object.fromEntries(VIDEOS.map((v) => [v.id, v]));

export const SERIES_NAMES: Record<string, string> = {
  'win-2024': 'How to Win at Poker in 2024',
  'win-3m': 'How to Win $3,000,000 in 3 Days',
  'hsp-takes': 'High Stakes Poker Takes',
  'six-max-theory': 'How to Play 6-Max Poker',
  'modern-theory-shr': 'How to Use Modern Poker Theory ($25K Super High Roller)',
  'modern-theory-wsop': 'Modern Poker Theory in Action (Road to the WSOP Final Table)',
  'old-vs-new': 'Old School vs New School Poker Analysis',
  'tourney-stages': 'Tournament Stages (6-Max Online)',
  'pgt-reviews': 'Hand Reviews by Round',
  'hand-breakdowns': 'WSOP Hand Breakdowns',
  'how-to-play': 'How to Play (game rules and strategy)',
  'quick-tips': 'Quick Strategy Tips',
  'other-games': 'Stud, Razz, Draw, Hi-Lo and Mixed Games (WSOP vlogs)',
};

export function youtubeUrl(id: string, startSec?: number): string {
  return `https://www.youtube.com/watch?v=${id}` + (startSec ? `&t=${Math.floor(startSec)}s` : '');
}

export function formatTime(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(s).padStart(2, '0')}`;
}
