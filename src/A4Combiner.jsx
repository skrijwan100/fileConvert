import { useEffect, useRef, useState } from 'react'
import { Download, FileImage, ImagePlus, LoaderCircle, X } from 'lucide-react'
import { combinePictures, downloadBlob, fileKind, imageExtensions } from './converter'

const imageAccept = imageExtensions.map((extension) => `.${extension}`).join(',')
const formatSize = (bytes) => `${new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(bytes / 1000)} KB`

function PagePreview({ blob }) {
  const image = useRef(null)

  useEffect(() => {
    const url = URL.createObjectURL(blob)
    image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])

  return <img className="a4-preview-image" ref={image} alt="Combined pictures on an A4 page" />
}

export default function A4Combiner() {
  const [pictures, setPictures] = useState([])
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef(null)
  const combining = useRef(false)

  async function selectPictures(selection) {
    if (!selection.length || combining.current) return
    const selected = Array.from(selection)
    if (selected.length > 2) {
      setError('Choose up to two pictures at a time.')
      return
    }
    if (selected.some((file) => fileKind(file) !== 'image' || !file.size)) {
      setError('Choose a JPG, PNG, WebP, BMP, GIF, or AVIF image.')
      return
    }

    const next = pictures.length === 1 && selected.length === 1 ? [...pictures, ...selected] : selected
    setPictures(next)
    setResult(null)
    setError('')
    if (next.length < 2) return

    combining.current = true
    setBusy(true)
    try {
      setResult(await combinePictures(next))
    } catch (failure) {
      setError(failure.message || 'The pictures could not be combined.')
    } finally {
      combining.current = false
      setBusy(false)
    }
  }

  function removePicture(index) {
    setPictures((current) => current.filter((_, pictureIndex) => index !== pictureIndex))
    setResult(null)
    setError('')
  }

  return (
    <div className="a4-workspace grid gap-5">
      <section className="card upload-card">
        <div className="card-heading">
          <h2>Add two pictures</h2>
          <p>Choose both pictures together or add them one at a time.</p>
        </div>
        <div
          className="drop-zone flex flex-col items-center justify-center text-center"
          onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = busy ? 'none' : 'copy' }}
          onDrop={(event) => { event.preventDefault(); selectPictures(event.dataTransfer.files) }}
        >
          <span className="upload-icon"><ImagePlus size={27} strokeWidth={1.75} /></span>
          <h3>Drag and drop pictures here</h3>
          <input
            ref={input} type="file" accept={imageAccept} multiple hidden aria-label="Choose pictures"
            onChange={(event) => { selectPictures(event.target.files); event.target.value = '' }}
          />
          <button type="button" className="primary-button inline-flex items-center gap-2" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <LoaderCircle size={17} className="animate-spin" /> : <ImagePlus size={17} />}
            {busy ? 'Combining…' : pictures.length === 1 ? 'Add another picture' : pictures.length === 2 ? 'Choose new pictures' : 'Choose pictures'}
          </button>
        </div>
        <p className="formats">JPG, PNG, WebP, BMP, GIF, AVIF</p>
        {error && <p className="download-error" role="alert">{error}</p>}
        <ul className="file-list">
          {[0, 1].map((index) => {
            const picture = pictures[index]
            return (
              <li className="file-row flex items-center gap-3" key={index}>
                <span className="file-icon"><FileImage size={18} /></span>
                <div className="min-w-0 flex-1">
                  <p className="file-name break-all">{picture?.name || `Picture ${index + 1}`}</p>
                  <p className="file-detail">{picture ? formatSize(picture.size) : 'No picture selected'}</p>
                </div>
                {picture && (
                  <button type="button" className="remove-button" aria-label={`Remove picture ${index + 1}`} disabled={busy} onClick={() => removePicture(index)}>
                    <X size={18} />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <section className="card output-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="card-heading">
            <h2>A4 preview</h2>
            <p>A4 portrait · 210 × 297 mm</p>
          </div>
          <button
            type="button" className="download-button inline-flex items-center gap-2"
            disabled={!result}
            onClick={() => downloadBlob(result.blob, 'fileframe-a4.jpg')}
          >
            <Download size={17} /> Download JPG
          </button>
        </div>
        <div className="a4-preview-stage grid place-items-center" aria-busy={busy}>
          {result ? <PagePreview blob={result.blob} /> : (
            <div className="a4-preview-image a4-preview-empty flex flex-col items-center justify-center gap-2 text-center">
              {busy ? <LoaderCircle size={24} className="animate-spin" /> : <FileImage size={25} strokeWidth={1.65} />}
              <span>{busy ? 'Preparing your page…' : 'Add two pictures to preview your page.'}</span>
            </div>
          )}
        </div>
        <p className="a4-summary flex flex-wrap items-center gap-x-2 gap-y-1" aria-live="polite">
          <span>{result ? result.arrangement : 'Automatic layout'}</span>
          <span className="format-chip">{result ? `JPG · ${formatSize(result.blob.size)}` : 'JPG · 100–300 KB'}</span>
        </p>
      </section>
    </div>
  )
}
