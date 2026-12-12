import backCoverCompassImg from '../assets/images/back_cover_compass_1797024905302.jpg';
import coverDeepOceanImg from '../assets/images/cover_deep_ocean_1797024905704.jpg';
import coverLogoCrestImg from '../assets/images/cover_logo_crest_1797090569328.jpg';
import introTidepoolImg from '../assets/images/intro_tidepool_explorer_1797024904484.jpg';
import quizCoralSanctuaryImg from '../assets/images/quiz_coral_sanctuary_1797024907943.jpg';
import spreadMidnightJellyImg from '../assets/images/spread_midnight_jelly_1797024905902.jpg';
import type { Booklet } from '../types/booklet';

export const DEFAULT_COVER_IMAGE = coverDeepOceanImg;
export const DEFAULT_COVER_LOGO = coverLogoCrestImg;
export const DEFAULT_VIDEO_URL = '/videos/bioluminescent_reef.mp4';

export const SAMPLE_IMAGE_PRESETS: Array<{ label: string; url: string }> = [
  { label: 'Deep Reef', url: coverDeepOceanImg },
  { label: 'Tidepool', url: introTidepoolImg },
  { label: 'Midnight Jelly', url: spreadMidnightJellyImg },
  { label: 'Coral Sunbeams', url: quizCoralSanctuaryImg },
  { label: 'Compass Rose', url: backCoverCompassImg },
];

export const INITIAL_BOOKLET: Booklet = {
  title: 'Deep Blue Glow',
  pages: [
    {
      id: 'page-1',
      layout: 'image',
      title: 'Twilight Bioluminescent Reef',
      imageUrl: coverDeepOceanImg,
    },
    {
      id: 'page-2',
      layout: 'video',
      title: 'Bioluminescent Reef Film',
      videoUrl: '/videos/bioluminescent_reef.mp4',
    },
    {
      id: 'page-3',
      layout: 'image',
      title: 'Sunlit Tidepool Sanctuary',
      imageUrl: introTidepoolImg,
    },
    {
      id: 'page-4',
      layout: 'image',
      title: 'Midnight Comb Jelly & Lanternfish',
      imageUrl: spreadMidnightJellyImg,
    },
    {
      id: 'page-5',
      layout: 'image',
      title: 'Coral Reef Sunbeams',
      imageUrl: quizCoralSanctuaryImg,
    },
    {
      id: 'page-6',
      layout: 'video',
      title: 'Coastal Tidepool Motion',
      videoUrl: '/videos/coastal_tidepool.mp4',
    },
  ],
};

export function createBlankBooklet(count?: number): Booklet {
  const suffix = Date.now().toString(36);
  const label = typeof count === 'number' && count > 0 ? `Booklet ${count + 1}` : 'My New Booklet';
  return {
    title: label,
    pages: [
      {
        id: `pg-${suffix}-1`,
        layout: 'image',
        title: 'Page 1',
        imageUrl: DEFAULT_COVER_IMAGE,
      },
      {
        id: `pg-${suffix}-2`,
        layout: 'video',
        title: 'Page 2',
        videoUrl: DEFAULT_VIDEO_URL,
      },
    ],
  };
}
