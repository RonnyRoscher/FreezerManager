import { render, screen } from '@testing-library/react';
import { CreditsPage } from './CreditsPage';
import type { TileImage } from '../tiles/tileImages';

const trout: TileImage = {
  file: 'fisch--bachforelle.webp',
  title: 'Bachforelle',
  author: 'Eric Engbretson',
  license: 'Public domain',
  licenseUrl: 'https://commons.wikimedia.org/wiki/Help:Public_domain',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Brown_trout.jpg',
};
const dill: TileImage = {
  file: 'kraeuter--dill.webp',
  title: 'Dill',
  author: 'Jemand',
  license: 'CC BY-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Dill.jpg',
};

test('lists every photo with author, license and source', () => {
  render(<CreditsPage images={[trout, dill]} />);
  expect(screen.getByRole('heading', { name: 'Bildnachweise' })).toBeInTheDocument();
  expect(screen.getByText('Fotos von Wikimedia Commons, für die App verkleinert und zugeschnitten.')).toBeInTheDocument();
  expect(screen.getByText('von Eric Engbretson')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute('href', dill.licenseUrl);
  const sources = screen.getAllByRole('link', { name: 'Quelle' });
  expect(sources.map((a) => a.getAttribute('href'))).toEqual([trout.sourceUrl, dill.sourceUrl]);
  expect(screen.getByRole('heading', { name: 'Dill' })).toBeInTheDocument();
});

test('says when there are no photos yet', () => {
  render(<CreditsPage images={[]} />);
  expect(screen.getByText('Noch keine Fotos hinterlegt.')).toBeInTheDocument();
});

test('leaves out the household’s own photos, which need no credit', () => {
  render(<CreditsPage images={[trout, { file: 'fonds.webp', title: 'Fonds', own: true }]} />);
  expect(screen.getByRole('heading', { name: 'Bachforelle' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Fonds' })).not.toBeInTheDocument();
});
