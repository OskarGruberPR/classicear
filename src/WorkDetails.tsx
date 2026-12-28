import {normalize,type Track} from './game/engine';
import type {WorkInfo} from './data/works';

type Language = 'de' | 'en';
const labels = {
  de:{piece:'Stück',composer:'Komponist',era:'Epoche',pieceType:'Stückart',year:'Kompositionsjahr',release:'Erscheinungsjahr'},
  en:{piece:'Piece',composer:'Composer',era:'Period',pieceType:'Work type',year:'Composition year',release:'Release year'}
};

const english:Record<string,string> = {
  Romantik:'Romantic',Spätromantik:'Late Romantic',Moderne:'Modern',Barock:'Baroque',
  Klassik:'Classical','Wiener Klassik':'Classical',Mittelalter:'Medieval',Gegenwart:'Contemporary',
  'Sinfonische Dichtung':'Tone poem',Orchestersuite:'Orchestral suite',Konzertouvertüre:'Concert overture',
  Oper:'Opera',Sinfonie:'Symphony',Tanz:'Dance',Walzer:'Waltz','Sinfonische Suite':'Symphonic suite',
  Opernouvertüre:'Opera overture',Variationen:'Variations','Szenische Kantate':'Scenic cantata',
  Ballett:'Ballet',Motette:'Motet','Sinfonische Tänze':'Symphonic dances',Marsch:'March',
  Lied:'Song',Konzert:'Concerto',Sonate:'Sonata',Ouvertüre:'Overture',Streichquartett:'String quartet'
};

export function term(value:string | undefined, lang:Language) {
  if (!value) return '—';
  const key=value.replace(/^≈ /,'');
  return lang==='en' && Object.hasOwn(english,key) ? value.replace(key,english[key]) : value;
}

export function WorkReveal({track,lang}:{track:Track;lang:Language}) {
  const t=labels[lang];
  return <>
    <div className="eyebrow">{t.piece}</div>
    <h2>{track.piece || track.title}</h2>
    <dl className="work-facts">
      <div><dt>{t.composer}</dt><dd>{track.composer || '—'}</dd></div>
      <div><dt>{t.year}</dt><dd className="work-year">{track.year}</dd></div>
      <div><dt>{t.era}</dt><dd>{term(track.era,lang)}</dd></div>
      <div><dt>{t.pieceType}</dt><dd>{term(track.pieceType,lang)}</dd></div>
    </dl>
    <div className="recording-credit">
      {track.piece && normalize(track.title)!==normalize(track.piece) && <p>{track.title}</p>}
      <p>{track.artist}{track.releaseYear && <> · {t.release} {track.releaseYear}</>}</p>
    </div>
  </>;
}

type Props = {
  lang:Language;
  track:WorkInfo & {title:string};
  disabled:boolean;
  onEdit:(details:WorkInfo)=>void;
};
export function WorkEditor({lang,track,disabled,onEdit}:Props) {
  const t=labels[lang];
  const fields=['piece','composer','era','pieceType'] as const;
  return <details className="work-editor">
    <summary>{lang==='de'?'Werkdaten bearbeiten':'Edit work details'}</summary>
    <div className="work-fields">
      {fields.map(key=><label key={key}>{t[key]}
        <input type="text" disabled={disabled} maxLength={key==='piece'?500:key==='composer'?300:100}
          value={track[key]??''} placeholder={key==='piece'?track.title:'—'}
          onChange={e=>onEdit({[key]:e.target.value})}/>
      </label>)}
    </div>
  </details>;
}

export function WorkSummary({track,lang}:{track:WorkInfo;lang:Language}) {
  const values=[track.composer,track.era && term(track.era,lang),track.pieceType && term(track.pieceType,lang)].filter(Boolean);
  return values.length ? <small className="work-summary">{values.join(' · ')}</small> : null;
}
