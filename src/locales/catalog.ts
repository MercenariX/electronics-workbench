import { logicLabels } from './logicLabels'
import {galleryLabels} from './galleryLabels'
import { displayLabels } from './display'
import { exampleLabels } from './exampleLabels'
import { runScope } from './runScope'
import { experimentLabels } from './experimentLabels'
import { workspaces } from './workspaces'
import { familyLabels } from './familyLabels'
import { truthLabels } from './truthLabels'
import { symbolLabels } from './symbolLabels'
import { peripherals } from './peripherals'
import { refinement } from './refinement'
import { parts } from './parts'
import { lab } from './lab'
import { editor } from './editor'
// English | Ukrainian | Japanese | French. One resource row per message.
export const locales = ['English', 'Українська', '日本語', 'Français']
export const messages = {
  ...galleryLabels,
  ...logicLabels,
  ...displayLabels,
  ...exampleLabels,
  ...runScope,
  ...editor,
  ...parts,
  ...lab,
  ...refinement,
  ...peripherals,
  ...symbolLabels,
  ...truthLabels,
  ...familyLabels,
  ...workspaces,
  ...experimentLabels,
  wireHelp: lab.wiringTip,
  tip2: lab.panTip,
  resetInterface: [
    'Reset interface scale',
    'Повернути масштаб інтерфейсу до 100%',
    'インターフェースの倍率を戻す',
    'Réinitialiser l’échelle de l’interface',
  ],
  uiScale: ['Interface scale', 'Масштаб інтерфейсу', 'インターフェースの倍率', 'Échelle de l’interface'],
  settings: ['Settings', 'Налаштування', '設定', 'Paramètres'],
  language: ['Language', 'Мова', '言語', 'Langue'],
  theme: ['Theme', 'Тема', 'テーマ', 'Thème'],
  light: ['Light', 'Світла', 'ライト', 'Clair'],
  dark: ['Dark', 'Темна', 'ダーク', 'Sombre'],
  grid: ['Grid', 'Сітка', 'グリッド', 'Grille'],
  snap: ['Snap to grid', 'Прив’язка до сітки', 'グリッドに吸着', 'Aligner sur la grille'],
  spacing: ['Grid spacing', 'Крок сітки', 'グリッド間隔', 'Pas de grille'],
  sensitivity: ['Zoom sensitivity', 'Чутливість масштабу', 'ズーム感度', 'Sensibilité du zoom'],
  zoomIn: ['Zoom in', 'Збільшити', '拡大', 'Zoom avant'],
  zoomOut: ['Zoom out', 'Зменшити', '縮小', 'Zoom arrière'],
  resetZoom: ['Actual size', 'Справжній розмір', '等倍', 'Taille réelle'],
  fit: ['Zoom to fit', 'Умістити все', '全体表示', 'Tout afficher'],
  fitSelection: ['Zoom to selection', 'Умістити вибране', '選択範囲を表示', 'Cadrer la sélection'],
  done: ['Done', 'Готово', '完了', 'Terminé'],
  close: ['Close', 'Закрити', '閉じる', 'Fermer'],
  cancel: ['Cancel', 'Скасувати', 'キャンセル', 'Annuler'],
  library: ['Components', 'Компоненти', '部品', 'Composants'],
  properties: ['Properties', 'Властивості', 'プロパティ', 'Propriétés'],
  ready: ['Ready', 'Готово', '準備完了', 'Prêt'],
  newSheet: ['New schematic', 'Нова схема', '新しい回路図', 'Nouveau schéma'],
  sheet: ['Schematic', 'Схема', '回路図', 'Schéma'],
  select: ['Select', 'Вибір', '選択', 'Sélection'],
  pan: ['Pan', 'Панорамування', '移動', 'Déplacement'],
  storageError: [
    'Local recovery storage unavailable. Save to a file.',
    'Відновлення недоступне. Збережіть файл.',
    '自動復元できません。ファイルに保存してください。',
    'Récupération indisponible. Enregistrez un fichier.',
  ],
}
export type Key = keyof typeof messages
export type Translate = (key: Key) => string
export const translate =
  (lang: number): Translate =>
  (key) =>
    messages[key][lang] ?? messages[key][0]
