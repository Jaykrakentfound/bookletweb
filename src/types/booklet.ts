export type PageLayoutType = 'image' | 'video' | 'cover';

export type VideoSourceType = 'none' | 'mp4' | 'youtube';

export interface BookPage {
  id: string;
  layout: PageLayoutType;
  title: string;
  imageUrl?: string;
  videoUrl?: string;
  logoUrl?: string;
  logoX?: number;
  logoY?: number;
  logoScale?: number;
}

export interface Booklet {
  title: string;
  pages: BookPage[];
}
