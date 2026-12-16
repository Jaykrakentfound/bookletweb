export type PageLayoutType = 'image' | 'video' | 'cover' | 'text';

export type VideoSourceType = 'none' | 'mp4' | 'youtube';

export type TextAlignType = 'left' | 'center' | 'right';
export type TextFontType = 'serif' | 'sans';
export type TextSizeType = 'sm' | 'md' | 'lg';
export type TextThemeType = 'light' | 'dark' | 'gold' | 'card-light' | 'card-dark';
export type PageBgThemeType = 'paper' | 'white' | 'cream' | 'sage' | 'navy' | 'charcoal';

export interface PageTextBlock {
  id: string;
  text: string;
  x: number;
  y: number;
  width?: number;
  align?: TextAlignType;
  font?: TextFontType;
  size?: TextSizeType;
  fontSizePx?: number;
  color?: string;
  customFontUrl?: string;
  customFontName?: string;
  theme?: TextThemeType;
}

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
  textHeading?: string;
  textBody?: string;
  textX?: number;
  textY?: number;
  textAlign?: TextAlignType;
  textFont?: TextFontType;
  textSize?: TextSizeType;
  textFontSizePx?: number;
  textColor?: string;
  customFontUrl?: string;
  customFontName?: string;
  textTheme?: TextThemeType;
  pageBg?: PageBgThemeType;
  textBlocks?: PageTextBlock[];
}

export interface Booklet {
  title: string;
  pages: BookPage[];
}
