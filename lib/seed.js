// İlk açılışda nümunə məzmun yaradır. Hamısı "Nümunə" kimi işarələnir və admin paneldən dəyişdirilir və ya silinir.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { db, ROOT, q, tx, items, settings, setSetting } from './db.js';

const t = (az, ru, en) => ({ az, ru, en }), img = n => `/assets/img/${n}.webp`;
export async function seed() {
  if (settings().seeded) return;
  const dir = path.join(ROOT, 'public/assets/img'), names = { hero: 'Ana səhifə', 'hero-m': 'Ana səhifə, telefon' }, files = [];
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.webp'))) { const m = await sharp(path.join(dir, f)).metadata(); files.push([f, m.width, m.height, fs.statSync(path.join(dir, f)).size]); }
  tx(() => {
    for (const [f, w, h, size] of files) q('INSERT OR IGNORE INTO media(kind, url, name, w, h, size, builtin) VALUES(?,?,?,?,?,?,1)').run('image', `/assets/img/${f}`, names[f.slice(0, -5)] || f.slice(0, -5), w, h, size);
    const cat = (n, i) => Number(q('INSERT INTO categories(name, sort) VALUES(?, ?)').run(JSON.stringify(n), i).lastInsertRowid);
    const c1 = cat(t('İdarəetmə və göstəricilər', 'Управление и индикация', 'Controls and displays'), 1), c2 = cat(t('Kabinə detalları', 'Детали кабины', 'Cabin parts'), 2), c3 = cat(t('Qapılar', 'Двери', 'Doors'), 3);
    const add = (type, slug, title, summary, images, x = {}) => items.save({ type, slug, title, summary, images: images.map(img), videos: [], body: t('', '', ''), specs: t('', '', ''), published: true, featured: true, sample: true, ...x });
    const spec = (w, f, m) => t(`Divar: ${w[0]}\nDöşəmə: ${f[0]}\nMetal detallar: ${m[0]}`, `Стены: ${w[1]}\nПол: ${f[1]}\nМеталл: ${m[1]}`, `Walls: ${w[2]}\nFloor: ${f[2]}\nMetal details: ${m[2]}`);
    const WN = ['qoz ağacı', 'орех', 'walnut'], WM = ['ağ mərmər', 'белый мрамор', 'white marble'], ST = ['fırçalanmış polad', 'шлифованная сталь', 'brushed steel'], BM = ['qara mərmər', 'чёрный мрамор', 'black marble'], GR = ['boz qranit', 'серый гранит', 'grey granite'], GO = ['qızılı', 'золото', 'gold'];
    add('lift', 'sernisin-lifti', t('Sərnişin lifti', 'Пассажирский лифт', 'Passenger lift'), t('Yaşayış və ofis binaları üçün. Qoz ağacı və qızılı detallar.', 'Для жилых и офисных зданий. Орех и золотые детали.', 'For residential and office buildings. Walnut with gold details.'), ['l-sernisin', 'ic', 'qapi'], { specs: spec(WN, BM, GO), cabin: { wall: 'walnut', floor: 'blackMarble', metal: 'gold', light: 'warm' } });
    add('lift', 'villa-lifti', t('Villa lifti', 'Лифт для виллы', 'Home lift'), t('Fərdi evlər üçün. Ağ mərmər kabinə, isti işıq.', 'Для частных домов. Кабина из белого мрамора, тёплый свет.', 'For private houses. White marble cabin with warm light.'), ['l-villa', 'l-villa-ic', 'p-tavan'], { specs: spec(WM, WM, GO), cabin: { wall: 'whiteMarble', floor: 'whiteMarble', metal: 'gold', light: 'warm' } });
    add('lift', 'yuk-lifti', t('Yük lifti', 'Грузовой лифт', 'Goods lift'), t('Anbar, mağaza və istehsalat üçün. Davamlı polad kabinə.', 'Для складов, магазинов и производства. Прочная стальная кабина.', 'For warehouses, shops and production. Durable steel cabin.'), ['l-yuk', 'l-yuk-ic', 'p-qapi'], { specs: spec(ST, GR, ST), cabin: { wall: 'steel', floor: 'granite', metal: 'steel', light: 'cold' } });
    add('lift', 'xestexana-lifti', t('Xəstəxana lifti', 'Больничный лифт', 'Hospital lift'), t('Tibb müəssisələri üçün. Asan təmizlənən polad səthlər.', 'Для медицинских учреждений. Стальные поверхности, которые легко мыть.', 'For medical facilities. Steel surfaces that are easy to clean.'), ['l-xestexana', 'l-yuk-ic', 'p-tutacaq'], { specs: spec(ST, WM, ST), cabin: { wall: 'steel', floor: 'whiteMarble', metal: 'steel', light: 'cold' } });
    const part = (s, n, d, i, c) => add('part', s, n, d, [i], { category_id: c, price: null, show_price: false, stock: 'order', code: '' });
    part('duyme-paneli', t('Düymə paneli', 'Панель кнопок', 'Button panel'), t('Kabinə üçün mərtəbə düymələri və ekran.', 'Кнопки этажей и экран для кабины.', 'Floor buttons and display for the cabin.'), 'p-panel', c1);
    part('cagiris-paneli', t('Çağırış paneli', 'Панель вызова', 'Call panel'), t('Mərtəbədə lifti çağırmaq üçün panel.', 'Панель вызова лифта на этаже.', 'Landing panel for calling the lift.'), 'p-cagiris', c1);
    part('mertebe-gostericisi', t('Mərtəbə göstəricisi', 'Индикатор этажа', 'Floor display'), t('Qapının üstündə mərtəbə və istiqamət.', 'Этаж и направление над дверью.', 'Floor and direction above the door.'), 'p-gosterici', c1);
    part('tutacaq', t('Tutacaq', 'Поручень', 'Handrail'), t('Kabinə divarı üçün metal tutacaq.', 'Металлический поручень для стены кабины.', 'Metal handrail for the cabin wall.'), 'p-tutacaq', c2);
    part('led-tavan', t('LED tavan', 'LED-потолок', 'LED ceiling'), t('Metal panel və LED işıqlı tavan.', 'Потолок с металлической панелью и LED-подсветкой.', 'Ceiling with a metal panel and LED lighting.'), 'p-tavan', c2);
    part('qapi-paneli', t('Qapı paneli', 'Дверная панель', 'Door panel'), t('Fırçalanmış metal lift qapısı.', 'Дверь лифта из шлифованного металла.', 'Brushed metal lift door.'), 'p-qapi', c3);
    const svc = (s, icon, n, d) => add('service', s, n, d, [], { icon, sample: false });
    svc('layihelendirme', 'plan', t('Layihələndirmə', 'Проектирование', 'Design'), t('Şaxtanın ölçüsünə və binaya uyğun lift həlli hazırlanır.', 'Подбираем решение под размеры шахты и здание.', 'A lift solution planned around the shaft and the building.'));
    svc('qurasdirma', 'tool', t('Quraşdırma', 'Монтаж', 'Installation'), t('Lift yerində yığılır, tənzimlənir və sınaqdan keçirilir.', 'Лифт собирают, настраивают и испытывают на объекте.', 'The lift is assembled, adjusted and tested on site.'));
    svc('texniki-baxim', 'check', t('Texniki baxım', 'Обслуживание', 'Maintenance'), t('Liftin vəziyyəti planlı şəkildə yoxlanılır.', 'Состояние лифта проверяется по графику.', 'The lift is inspected on a planned schedule.'));
    svc('temir', 'fix', t('Təmir', 'Ремонт', 'Repair'), t('Nasazlıq tapılır, köhnəlmiş hissələr dəyişdirilir.', 'Находим неисправность и меняем изношенные детали.', 'Faults are found and worn parts are replaced.'));
    svc('modernizasiya', 'up', t('Modernizasiya', 'Модернизация', 'Modernisation'), t('Köhnə liftin kabinəsi, qapıları və idarəetməsi yenilənir.', 'Обновляем кабину, двери и управление старого лифта.', 'The cabin, doors and controls of an older lift are renewed.'));
    const work = (s, n, i) => add('project', s, n, t('Bu, nümunə yazıdır. Admin paneldən öz işinizin şəkil və məlumatı ilə əvəz edin.', 'Это пример. Замените его своими фото и описанием в админ-панели.', 'This is a sample entry. Replace it with your own photos and details in the admin panel.'), i, { place: t('', '', ''), year: '' });
    work('numune-is-1', t('Qara mərmər foye', 'Холл из чёрного мрамора', 'Black marble lobby'), ['qapi', 'x-kabine', 'ic']); work('numune-is-2', t('Villa daxili lift', 'Лифт внутри виллы', 'Lift inside a villa'), ['l-villa', 'x-doseme', 'l-villa-ic']); work('numune-is-3', t('Polad kabinə', 'Стальная кабина', 'Steel cabin'), ['l-xestexana', 'l-yuk-ic', 'p-tutacaq']);
    setSetting('seeded', true);
  });
}
