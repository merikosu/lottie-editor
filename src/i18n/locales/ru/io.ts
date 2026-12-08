import { pluralRu } from '../../plural'
import type en from '../en/io'

const frames = (n: number) => pluralRu(n, 'кадр', 'кадра', 'кадров')
const animations = (n: number) => pluralRu(n, 'анимация', 'анимации', 'анимаций')

const io: typeof en = {
  title: 'Файлы',

  commands: {
    new: 'Новая анимация…',
    open: 'Открыть…',
    openUrl: 'Открыть по ссылке…',
    samples: 'Примеры…',
    download: 'Скачать',
    close: 'Закрыть',
    revert: 'Вернуть исходную версию…',
    switchAnimation: 'Переключить анимацию…',
    clearRecents: 'Очистить недавние файлы',
    openRecent: (name) => `Открыть недавний: ${name}`,
    autosave: 'Автосохранение в браузере',
  },

  history: {
    revert: 'Возврат к исходной версии',
    embedImages: (n) =>
      n === 1
        ? 'Встраивание изображения'
        : `Встраивание ${pluralRu(n, 'изображения', 'изображений', 'изображений')}`,
  },

  welcome: {
    tagline:
      'Редактируйте файлы Lottie и dotLottie прямо в браузере. Файлы остаются на этом устройстве.',
    dropTitle: 'Перетащите сюда файл Lottie',
    dropHintOr: 'или вставьте JSON либо ссылку',
    openFile: 'Открыть файл…',
    newAnimation: 'Новая анимация',
    openUrl: 'Открыть по ссылке',
    opening: (name) => `Открывается «${name}»…`,
    recent: 'Недавние',
    clearRecents: 'Очистить',
    clearConfirm: 'Удалить все недавние файлы из браузера?',
    clearConfirmAction: 'Удалить все',
    addedToRecent: (name, n) => `Открыт «${name}». Остальные файлы (${n}) добавлены в недавние.`,
    showMore: (n) => `Показать ещё ${n}`,
    showLess: 'Свернуть',
    samples: 'Примеры',
    samplesHint: 'Стикеры и эмодзи из Telegram\u00a0— откройте и посмотрите, как они устроены',
  },

  recent: {
    edited: (when) => `Изменён ${when}`,
    opened: (when) => `Открыт ${when}`,
    remove: 'Убрать из недавних',
    open: 'Открыть',
    download: 'Скачать копию',
    missing: (name) => `«${name}» больше не хранится в браузере`,
    missingHint: 'Возможно, данные браузера были очищены. Файл убран из недавних.',
  },

  samples: {
    names: {
      'astral-shard': 'Огненный кристалл',
      'glass-heart': 'Стеклянное сердце',
      'snow-mittens': 'Снежные варежки',
      'genie-lamp': 'Лампа джинна',
      'space-snake': 'Космическая змейка',
      'berry-box': 'Коробка клубники',
      'water-buddy': 'Водяной малыш',
      'spooky-letter': 'Колдовская буква',
    },
    features: {
      'astral-shard': 'Морфинг пламени, градиенты',
      'glass-heart': 'Инверсные трек-маски, блики',
      'snow-mittens': 'Градиенты, обрезка контуров',
      'genie-lamp': 'Морфинг, обрезка контуров',
      'space-snake': 'Свечение, морфинг, прозрачность',
      'berry-box': 'Связи слоёв, градиенты',
      'water-buddy': 'Простой персонаж, 7 слоёв',
      'spooky-letter': 'Морфинг букв, искры',
    },
    featured: 'Пример дня',
    openFeatured: 'Открыть в редакторе',
    dialogTitle: 'Примеры',
    dialogDescription: 'Пример откроется вместо текущей анимации. Она останется в недавних.',
    dialogDescriptionNoAutosave: 'Пример откроется вместо текущей анимации.',
  },

  drop: {
    open: 'Отпустите, чтобы открыть',
    replaces: (name) => `Заменит «${name}». Файл останется в недавних.`,
    replacesNoAutosave: (name) => `Заменит «${name}»`,
    images: 'Отпустите, чтобы добавить изображения',
    imagesHint: 'Они будут добавлены в текущую анимацию',
    imagesNoDoc: 'Сначала откройте анимацию',
    imagesNoDocHint: 'Изображения добавляются в открытую анимацию',
    optimize: 'Отпустите, чтобы оптимизировать',
    optimizeHint: 'Файлы будут добавлены в очередь',
    optimizeImages: 'Оптимизировать можно только анимации',
    customizeImages: 'Отпустите, чтобы заменить выбранный элемент',
    customizeImagesHint: 'SVG или изображение\u00a0— подгонку и цвета можно настроить дальше',
    optimizeImagesHint: 'Перетащите файлы .json, .lottie, .tgs или .zip',
  },

  save: {
    saving: 'Сохранение…',
    saved: 'Сохранено на устройстве',
    savedTooltip: (time) =>
      `Автосохранено в браузере в ${time}. Данные браузера могут быть очищены\u00a0— скачайте копию, чтобы не потерять файл.`,
    savingTooltip: 'Изменения сохраняются в браузере',
    notSavedQuota: 'Не сохранено: нет места',
    notSavedUnavailable: 'Не сохранено: хранилище недоступно',
    errorTooltip:
      'Последние изменения есть только в этой вкладке. Скачайте копию, чтобы их не потерять.',
    downloadCopy: 'Скачать копию',
  },

  restore: {
    restored: (name) => `Восстановлен «${name}»`,
    edited: (when) => `Изменён ${when}`,
    opened: (when) => `Открыт ${when}`,
    startFresh: 'Начать заново',
  },

  time: {
    justNow: 'только что',
  },

  units: { B: 'Б', KB: 'КБ', MB: 'МБ', GB: 'ГБ' },

  newDoc: {
    title: 'Новая анимация',
    name: 'Название',
    namePlaceholder: 'Без названия',
    size: 'Размер',
    presets: {
      square: 'Квадрат',
      post: 'Пост',
      landscape: 'Альбомный',
      portrait: 'Портретный',
      icon: 'Иконка',
      custom: 'Свой',
    },
    anySize: 'Любой размер',
    widthShort: 'Ш',
    heightShort: 'В',
    swap: 'Поменять ширину и высоту',
    frameRate: 'Частота кадров',
    customFps: 'Своя',
    duration: 'Длительность',
    frames,
    create: 'Создать',
  },

  openUrl: {
    title: 'Открыть по ссылке',
    description: 'Прямая ссылка на файл .json, .lottie или .tgs.',
    placeholder: 'https://example.com/animation.json',
    open: 'Открыть',
    connecting: 'Подключение…',
    downloading: (loaded, total) =>
      total ? `Загружено ${loaded} из ${total}` : `Загружено ${loaded}`,
    reading: 'Чтение файла…',
    invalid: 'Введите ссылку, которая начинается с https://',
    githubRewritten: 'Ссылки на страницы GitHub открываются как исходные файлы.',
  },

  picker: {
    title: 'Выберите анимацию',
    description: (file, n) => `В «${file}» ${animations(n)}. Остальные сохранятся в файле.`,
    descriptionList: (file, n) => `В «${file}» ${animations(n)}. Выберите, какую открыть.`,
    descriptionPaste: (n) => `Во вставленном JSON ${animations(n)}. Выберите, какую открыть.`,
    search: 'Фильтр анимаций',
    noMatches: 'Нет подходящих анимаций',
    initial: 'По умолчанию',
    current: 'Открыта',
    switchTitle: 'Переключить анимацию',
    switchDescription: 'Изменения текущей анимации сохранятся в файле.',
  },

  confirm: {
    revertTitle: 'Вернуть исходную версию файла?',
    revertDescription:
      'Все изменения с момента открытия будут заменены. Это действие можно отменить.',
    revert: 'Вернуть',
    discardTitle: 'Не сохранять изменения?',
    discardDescription: (name) =>
      `Изменения в «${name}» нигде не сохранены: автосохранение выключено.`,
    discard: 'Не сохранять',
    downloadFirst: 'Скачать копию',
  },

  errors: {
    openTitle: (name) => `Не удалось открыть «${name}»`,
    openTitleGeneric: 'Не удалось открыть файл',
    empty: 'Файл пуст.',
    invalidJsonAt: (found, line, column) =>
      `Это некорректный JSON: неожиданный символ ${found} (строка ${line}, столбец ${column}).`,
    invalidJsonEnd: (line) => `Это некорректный JSON: файл обрывается (строка ${line}).`,
    invalidJson: 'Это некорректный JSON.',
    // Genitive: it follows «неожиданный символ».
    lineBreak: 'перевода строки',
    quote: (s) => `«${s}»`,
    notLottie: 'Этот JSON не является анимацией Lottie.',
    hints: {
      'dotlottie-manifest': 'Похоже, это манифест файла .lottie. Откройте сам файл .lottie.',
      theme: 'Похоже, это тема dotLottie. Откройте файл .lottie, в котором она находится.',
      'state-machine':
        'Похоже, это машина состояний dotLottie. Откройте файл .lottie, в котором она находится.',
      partial: 'Похоже, это часть анимации (слои или фигуры без настроек композиции).',
    },
    corruptZip: 'Архив повреждён или не является ZIP-файлом.',
    noAnimation: 'В архиве нет анимации Lottie.',
    corruptGzip: 'Стикер Telegram повреждён: это некорректные данные gzip.',
    html: 'Это веб-страница, а не файл анимации. Используйте прямую ссылку на файл .json или .lottie.',
    image: 'Изображения нельзя открыть как анимацию.',
    imageNoDoc:
      'Сначала откройте или создайте анимацию, затем перетащите изображения, чтобы добавить их.',
    unsupported: (ext) =>
      ext
        ? `Файлы .${ext} не поддерживаются. Откройте файл .json, .lottie, .tgs или .zip.`
        : 'Этот тип файлов не поддерживается. Откройте файл .json, .lottie, .tgs или .zip.',
    readFailed: 'Браузеру не удалось прочитать файл.',
    unexpected: 'При открытии файла что-то пошло не так.',
    network:
      'Сервер недоступен или не разрешает загрузку с других сайтов. Скачайте файл и откройте его.',
    http: (status, text) => `Сервер ответил ошибкой ${status}${text ? ` (${text})` : ''}.`,
    tooLarge: 'Файл слишком большой, чтобы открыть его в браузере.',
    downloadTitle: 'Не удалось загрузить файл',
    storageTitle: 'Ошибка хранилища браузера',
    storageFull:
      'Хранилище браузера для этого сайта заполнено. Удалите часть недавних файлов или скачайте копии.',
    storageUnavailable: 'Хранилище браузера недоступно\u00a0— например, в режиме инкогнито.',
    saveFailed: 'Не удалось сохранить файл',
    saveUnexpected:
      'При записи что-то пошло не так. Попробуйте ещё раз или экспортируйте файл в другом формате.',
    v2Required: 'Для тем и машин состояний нужен dotLottie 2.',
    tooManyFiles: (name, n) =>
      `Открыт «${name}». Одновременно открывается только одна анимация\u00a0— остальные файлы (${n}) пропущены.`,
  },

  warnings: {
    repairs: (n) =>
      `Открыт с ${pluralRu(n, 'автоматическим исправлением', 'автоматическими исправлениями', 'автоматическими исправлениями')}`,
    notes: (n) =>
      `Открыт с ${pluralRu(n, 'предупреждением', 'предупреждениями', 'предупреждениями')}`,
    both: (repairs, warnings) =>
      `Открыт: ${pluralRu(repairs, 'исправление', 'исправления', 'исправлений')}, ${pluralRu(warnings, 'предупреждение', 'предупреждения', 'предупреждений')}`,
    more: (n) => `и ещё ${n}`,
    'no-manifest':
      'В файле .lottie нет манифеста, поэтому некоторые плееры могут его не открыть. При сохранении манифест будет добавлен.',
    'invalid-manifest': 'Манифест повреждён и был проигнорирован.',
    'missing-animation': (id) => `В манифесте указана анимация «${id}», но её файла нет.`,
    'unlisted-animation': (path) => `Файл «${path}» не указан в манифесте.`,
    'invalid-animation': (path) => `«${path}» не является корректной анимацией и пропущен.`,
    'missing-asset': (id) => `Изображение «${id}» отсутствует в файле.`,
    'external-asset': (id) => `Изображение «${id}» загружается из интернета.`,
    'missing-entry': (id) => `«${id}» указан в манифесте, но отсутствует.`,
    'invalid-entry': (path) => `«${path}» повреждён и сохранён без изменений.`,
    'skipped-entry': (path) => `Не удалось распаковать «${path}», файл пропущен.`,
    salvaged: 'Архив был повреждён; читаемые файлы восстановлены.',
    'corrupt-entry': (path) => `«${path}» повреждён и пропущен.`,
    'external-images': (n, names) =>
      `${pluralRu(n, 'изображение хранится', 'изображения хранятся', 'изображений хранится')} вне файла (${names}). Перетащите файлы изображений в окно, чтобы встроить их.`,
  },

  repairs: {
    frameRate: (value) => `Некорректная частота кадров (${value}) заменена на 30 к/с.`,
    inPoint: 'Отсутствующий начальный кадр установлен на 0.',
    outPoint: 'Некорректный конечный кадр исправлен.',
    width: 'Некорректная ширина заменена на 512.',
    height: 'Некорректная высота заменена на 512.',
    layers: 'Создан отсутствующий список слоёв.',
  },
}

export default io
