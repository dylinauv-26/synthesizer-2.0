import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Tour — режим «новичок»: по очереди подсвечивает блоки интерфейса и объясняет, что в них происходит.
 * Шаг привязан к элементу через атрибут data-tour. Шаг без target показывается по центру экрана.
 */
export const TOUR_STEPS = [
  {
    title: 'Это синтезатор, на котором играет алгоритм',
    text: 'Перед вами карта звёздных систем. Каждая точка — нота, каждая система — голос синтезатора. Алгоритм кластеризации решает, какой спутник какой планете принадлежит, и пока он учится, музыка меняется. Экскурсия покажет все блоки, это займёт минуту.',
  },
  {
    target: 'space',
    title: 'Карта кластеров',
    text: 'Маленькие светящиеся точки — спутники, это ноты. Чем правее точка, тем правее она звучит; чем выше — тем выше нота. Большие шары — планеты, центры кластеров: они гудят постоянным тоном. Орбиты показывают форму кластера. Светлый луч идёт слева направо, и спутник звучит, когда луч его пересекает.',
    tip: 'Кликните по пустому месту — появится новый спутник. Спутники и планеты можно перетаскивать, двойной клик удаляет спутник.',
  },
  {
    target: 'status',
    title: 'Как идёт обучение',
    text: 'Эпоха — сколько шагов сделал алгоритм. Рядом — функция потерь и её кривая: пока она падает, модель учится и музыка меняется. Когда модель сошлась, наступает кульминация.',
  },
  {
    target: 'algo',
    title: 'Алгоритм',
    text: 'Три способа делить точки на кластеры, и каждый звучит по-своему. K-средних двигает планеты к центрам облаков. Смесь гауссиан делит спорные спутники между двумя голосами. DBSCAN «заливает» плотные места, а одинокие точки превращает в шум.',
  },
  {
    target: 'data',
    title: 'Данные',
    text: 'Форма датасета — это мелодический материал: облака, вытянутые облака, два полумесяца или кольцо в кольце. При смене формы точки не исчезают, а перелетают на новые места.',
    tip: '«Очистить» убирает всё — можно расставить спутники самому.',
  },
  {
    target: 'fit',
    title: 'Обучение',
    text: '«Шаг» делает одну итерацию алгоритма: планеты перелетают, спутники меняют цвет и тембр. «В ритме» шагает сам, раз в такт. «Сброс» бросает планеты заново в случайные места.',
  },
  {
    target: 'energy',
    title: 'Энергия',
    text: 'Главная ручка настроения. Чем выше энергия, тем больше спутников звучит на каждом проходе, тем ярче тембры и плотнее ритм: сначала появляется хэт, потом бочка, бас, малый барабан.',
  },
  {
    target: 'cluster',
    title: 'Выбранная планета',
    text: 'У каждой планеты своё имя и свой тембр. Здесь видно, как звучит выбранная, сколько у неё нот-спутников и насколько кластер размазан (σ). Стрелки листают планеты; можно и просто кликнуть по планете на карте.',
  },
  {
    target: 'fx',
    title: 'Эффекты голоса',
    text: 'У каждого голоса два своих эффекта и посыл на общий реверб. Их можно включать и выключать, а сам голос — заглушить.',
  },
  {
    target: 'params',
    title: 'Параметры модели',
    text: 'Число кластеров — это число голосов. «Точек» — сколько нот в датасете. «Плавность» — как долго планета летит на новое место. У DBSCAN вместо числа кластеров радиус соседства ε и число соседей.',
  },
  {
    target: 'scale',
    title: 'Лад',
    text: 'Все ноты всегда попадают в выбранный лад, поэтому любой датасет звучит стройно. Бас каждый такт меняет ноту, и гармония движется.',
  },
  {
    target: 'transport',
    title: 'Старт, автопилот и живая игра',
    text: 'Круглая кнопка запускает звук. На автопилоте инструмент сам ведёт композицию: бросает планеты, обучает модель, меняет данные и алгоритм. «Играть самому» превращает клавиши A S D F G H J K L в ноты.',
    tip: 'Включите «играть самому», нажмите ⏎ — и сыгранные ноты останутся на карте спутниками.',
  },
  {
    target: 'timeline',
    title: 'Форма композиции',
    text: 'Семь частей композиции по порядку: 1 — начало, 2 — обучение, 3 — кульминация, 4 — бридж, 5 — вторая часть, 6 — её кульминация, 7 — бридж обратно в начало. Текущая часть подсвечена, по клику можно перейти к любой.',
  },
  {
    target: 'sequencer',
    title: 'Секвенсор',
    text: 'То же, что на карте, но в виде сетки: строка — голос, столбец — шестнадцатая доля. Точка горит, если на этом шаге у голоса есть ноты. Нижняя строка — бочка и малый барабан. Сетка меняется сама, когда меняются данные или модель.',
  },
  {
    target: 'mix',
    title: 'Микс голосов',
    text: 'Громкость каждого голоса, планет-дронов, баса и ударных. Потяните столбик вверх или вниз. Внутри столбика бежит уровень сигнала.',
  },
  {
    title: 'Готово',
    text: 'Нажмите круглую кнопку и послушайте один круг на автопилоте, а потом попробуйте перетащить планету. Экскурсию можно открыть снова кнопкой «новичок» внизу.',
  },
];

const SEEN_KEY = 'centroid-tour-seen';
const GAP = 14;
const CARD_W = 340;

export function tourSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return true; // хранилище недоступно — не открываем экскурсию сами при каждом заходе
  }
}

export default function Tour({ onClose }) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState(null);
  const [cardPos, setCardPos] = useState(null);
  const card = useRef(null);
  const step = TOUR_STEPS[index];
  const last = index === TOUR_STEPS.length - 1;

  const close = () => {
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch { /* без хранилища просто закрываем */ }
    onClose();
  };
  const go = (d) => {
    const next = index + d;
    if (next < 0) return;
    if (next >= TOUR_STEPS.length) return close();
    setIndex(next);
  };

  // положение подсветки: находим блок, прокручиваем к нему и следим за изменением размеров окна
  useLayoutEffect(() => {
    const el = step.target ? document.querySelector(`[data-tour="${step.target}"]`) : null;
    if (!el) {
      setBox(null);
      return undefined;
    }
    el.scrollIntoView({ block: window.innerWidth < 900 ? 'center' : 'nearest', inline: 'nearest' });
    const measure = () => {
      const r = el.getBoundingClientRect();
      setBox({ x: r.left - 6, y: r.top - 6, w: r.width + 12, h: r.height + 12 });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [index]);

  // карточка встаёт с той стороны от блока, где больше места
  useLayoutEffect(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(CARD_W, vw - 24);
    const h = card.current?.offsetHeight ?? 220;
    if (!box || vw < 700) {
      setCardPos(box && vw < 700 ? { left: 12, top: box.y + box.h / 2 < vh / 2 ? vh - h - 12 : 12, width: vw - 24 } : { left: (vw - w) / 2, top: Math.max(12, (vh - h) / 2), width: w });
      return;
    }
    const room = { right: vw - (box.x + box.w), left: box.x, bottom: vh - (box.y + box.h), top: box.y };
    const clampY = (y) => Math.min(vh - h - 12, Math.max(12, y));
    const clampX = (x) => Math.min(vw - w - 12, Math.max(12, x));
    let pos;
    if (room.right >= w + GAP + 12) pos = { left: box.x + box.w + GAP, top: clampY(box.y) };
    else if (room.left >= w + GAP + 12) pos = { left: box.x - w - GAP, top: clampY(box.y) };
    else if (room.bottom >= h + GAP + 12) pos = { left: clampX(box.x), top: box.y + box.h + GAP };
    else if (room.top >= h + GAP + 12) pos = { left: clampX(box.x), top: box.y - h - GAP };
    else pos = { left: clampX(box.x + box.w - w - 16), top: clampY(box.y + 16) }; // блок во весь экран — карточка внутри него
    setCardPos({ ...pos, width: w });
  }, [box, index]);

  useEffect(() => {
    card.current?.querySelector('[data-primary]')?.focus();
  }, [index]);

  // пока экскурсия открыта, клавиши управляют ею, а не синтезатором
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Tab') return;
      e.stopImmediatePropagation();
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="tour-shade" onClick={close} />
      {box ? (
        <div className="tour-spot" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />
      ) : (
        <div className="tour-spot is-empty" />
      )}
      <div className="tour-card" ref={card} style={cardPos ?? { visibility: 'hidden' }}>
        <p className="tour-count">шаг {index + 1} из {TOUR_STEPS.length}</p>
        <h2 id="tour-title">{step.title}</h2>
        <p>{step.text}</p>
        {step.tip && <p className="tour-tip"><b>Попробуйте после экскурсии.</b> {step.tip}</p>}
        <div className="tour-progress" aria-hidden="true">
          {TOUR_STEPS.map((s, i) => <i key={s.title} className={i <= index ? 'is-done' : ''} />)}
        </div>
        <div className="tour-actions">
          <button type="button" className="tour-skip" onClick={close}>{last ? 'закрыть' : 'пропустить'}</button>
          {index > 0 && <button type="button" className="pill" onClick={() => go(-1)}>← назад</button>}
          <button type="button" className="pill is-primary" data-primary onClick={() => go(1)}>{last ? 'начать играть' : 'дальше →'}</button>
        </div>
      </div>
    </div>
  );
}
