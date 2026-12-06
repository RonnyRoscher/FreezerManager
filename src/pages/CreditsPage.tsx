import { allTileImages, creditedImages, tileImageSrc, type TileImage } from '../tiles/tileImages';

/** Credits for the tile photos, as their licenses require. */
export function CreditsPage({ images: all = allTileImages() }: { images?: TileImage[] }) {
  const images = creditedImages(all);
  return (
    <div className="credits">
      <h1>Bildnachweise</h1>
      <p>Fotos von Wikimedia Commons, für die App verkleinert und zugeschnitten.</p>
      {images.length === 0 && <p className="status">Noch keine Fotos hinterlegt.</p>}
      {images.map((image) => (
        <section className="card credit" key={image.file} aria-label={image.title}>
          <img src={tileImageSrc(image)} alt="" loading="lazy" />
          <div>
            <h2>{image.title}</h2>
            <p>von {image.author}</p>
            <p>
              <a href={image.licenseUrl} target="_blank" rel="noreferrer">
                {image.license}
              </a>
              {' · '}
              <a href={image.sourceUrl} target="_blank" rel="noreferrer">
                Quelle
              </a>
            </p>
          </div>
        </section>
      ))}
    </div>
  );
}
