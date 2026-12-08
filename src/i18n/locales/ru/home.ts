import type en from '../en/home'

const home: typeof en = {
  tagline: 'Редактируйте, кастомизируйте и сжимайте Lottie прямо в браузере. Файлы остаются у вас.',

  services: {
    edit: {
      description: 'Слои, ключи, тайминг и JSON',
      action: 'Открыть файл…',
      drop: 'Отпустите для правки',
      dropHint: 'Откроется в редакторе',
    },
    customize: {
      description: 'Логотип, цвета и тексты',
      drop: 'Отпустите для кастомизации',
      dropHint: 'Откроется в кастомизации',
    },
    optimize: {
      // No-break space: the dash stays at the end of the line in Russian typesetting.
      description: 'Меньше файл\u00a0— тот же вид',
      drop: 'Отпустите для оптимизации',
      dropHint: 'Файлы встанут в очередь',
    },
  },

  replaces: (name) => `Заменит «${name}»`,
  newAnimation: 'Новая анимация',
  openUrl: 'Открыть по ссылке…',
  hint: 'Перетащите файлы на карточку или вставьте JSON либо ссылку',

  ownFile: {
    title: 'Свой файл',
    hint: 'Перетащите сюда .json, .lottie или .tgs',
  },

  current: {
    label: 'Открытая анимация',
    continue: 'Продолжить редактирование',
    customize: 'Кастомизировать',
    optimize: 'Оптимизировать',
  },

  menu: {
    customize: 'Открыть в кастомизации',
    optimize: 'Оптимизировать',
  },
}

export default home
