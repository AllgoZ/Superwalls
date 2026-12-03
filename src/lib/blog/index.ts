import cleaningRoutine from "./posts/kitchen-cleaning-routine";
import crayonMarks from "./posts/remove-crayon-pencil-marks-from-walls";
import buyingGuide from "./posts/kitchen-wall-protection-film-buying-guide";
import festive from "./posts/festive-deep-cleaning-checklist";
import rolls from "./posts/how-many-rolls-wall-protection-film";
import eraser from "./posts/how-to-use-wall-eraser-sponge";
import meet from "./posts/meet-superwalls";
import protect from "./posts/protect-kitchen-wall-from-oil-stains";
import oilStains from "./posts/remove-oil-stains-from-kitchen-wall";
import comparison from "./posts/wall-film-vs-tiles-vs-paint";
import type { BlogPost } from "./types";

export type { BlogPost };

/** In reading order; the list page shows them as they are here. */
export const BLOG_POSTS: BlogPost[] = [meet, protect, buyingGuide, rolls, comparison, oilStains, crayonMarks, eraser, cleaningRoutine, festive];

export const getBlogPost = (slug: string): BlogPost | undefined => BLOG_POSTS.find((post) => post.slug === slug);
