import { defineComponent, h } from 'vue';

import AppWindow from 'kubai-icons-vue/line/icons/app-window';
import Apps from 'kubai-icons-vue/line/icons/apps';
import BookOpen from 'kubai-icons-vue/line/icons/book-open';
import Check from 'kubai-icons-vue/line/icons/check';
import ChevronDown from 'kubai-icons-vue/line/icons/chevron-down';
import ChevronUp from 'kubai-icons-vue/line/icons/chevron-up';
import CircleCheck from 'kubai-icons-vue/line/icons/circle-check';
import CircleX from 'kubai-icons-vue/line/icons/circle-x';
import Database from 'kubai-icons-vue/line/icons/database';
import Delete from 'kubai-icons-vue/line/icons/delete';
import Desktop from 'kubai-icons-vue/line/icons/desktop';
import Download from 'kubai-icons-vue/line/icons/download';
import Eye from 'kubai-icons-vue/line/icons/eye';
import EyeOff from 'kubai-icons-vue/line/icons/eye-off';
import Export from 'kubai-icons-vue/line/icons/export';
import FileLock from 'kubai-icons-vue/line/icons/file-lock';
import Folder from 'kubai-icons-vue/line/icons/folder';
import FolderPlus from 'kubai-icons-vue/line/icons/folder-plus';
import Globe from 'kubai-icons-vue/line/icons/globe';
import Grip from 'kubai-icons-vue/line/icons/grip';
import Image from 'kubai-icons-vue/line/icons/image';
import Import from 'kubai-icons-vue/line/icons/import';
import Info from 'kubai-icons-vue/line/icons/info';
import Link from 'kubai-icons-vue/line/icons/link';
import Loader from 'kubai-icons-vue/line/icons/loader';
import Lock from 'kubai-icons-vue/line/icons/lock';
import Maximize from 'kubai-icons-vue/line/icons/maximize';
import Minimize from 'kubai-icons-vue/line/icons/minimize';
import Minus from 'kubai-icons-vue/line/icons/minus';
import MoreHorizontal from 'kubai-icons-vue/line/icons/more-horizontal';
import Palette from 'kubai-icons-vue/line/icons/palette';
import Pencil from 'kubai-icons-vue/line/icons/pencil';
import Pin from 'kubai-icons-vue/line/icons/pin';
import Plus from 'kubai-icons-vue/line/icons/plus';
import Search from 'kubai-icons-vue/line/icons/search';
import Settings from 'kubai-icons-vue/line/icons/settings';
import Sliders from 'kubai-icons-vue/line/icons/sliders';
import Sync from 'kubai-icons-vue/line/icons/sync';
import TextSize from 'kubai-icons-vue/line/icons/text-size';
import Upload from 'kubai-icons-vue/line/icons/upload';
import X from 'kubai-icons-vue/line/icons/x';
import Zap from 'kubai-icons-vue/line/icons/zap';

/**
 * Keep the existing icon contract while rendering Kubai line icons.
 * The compatibility class lets the existing Ant Design selectors continue to
 * control inherited color and font-size, while `1em` keeps the old dimensions.
 */
function compatIcon(Icon) {
  return defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => h(Icon, {
        ...attrs,
        size: attrs.size ?? '1em',
        trigger: attrs.trigger ?? 'none',
        class: ['anticon', attrs.class],
      }, slots);
    },
  });
}

export const AppstoreOutlined = compatIcon(Apps);
export const BgColorsOutlined = compatIcon(Palette);
export const BookOutlined = compatIcon(BookOpen);
export const CheckCircleOutlined = compatIcon(CircleCheck);
export const CheckOutlined = compatIcon(Check);
export const ChromeOutlined = compatIcon(AppWindow);
export const CloseCircleFilled = compatIcon(CircleX);
export const CloseOutlined = compatIcon(X);
export const CompressOutlined = compatIcon(Minimize);
export const ControlOutlined = compatIcon(Sliders);
export const DatabaseOutlined = compatIcon(Database);
export const DeleteOutlined = compatIcon(Delete);
export const DesktopOutlined = compatIcon(Desktop);
export const DownOutlined = compatIcon(ChevronDown);
export const DownloadOutlined = compatIcon(Download);
export const DragOutlined = compatIcon(Grip);
export const EditOutlined = compatIcon(Pencil);
export const EllipsisOutlined = compatIcon(MoreHorizontal);
export const ExpandOutlined = compatIcon(Maximize);
export const ExportOutlined = compatIcon(Export);
export const EyeInvisibleOutlined = compatIcon(EyeOff);
export const EyeOutlined = compatIcon(Eye);
export const FileProtectOutlined = compatIcon(FileLock);
export const FolderAddOutlined = compatIcon(FolderPlus);
export const FolderOutlined = compatIcon(Folder);
export const FontSizeOutlined = compatIcon(TextSize);
export const GlobalOutlined = compatIcon(Globe);
export const HolderOutlined = compatIcon(Grip);
export const ImportOutlined = compatIcon(Import);
export const InfoCircleOutlined = compatIcon(Info);
export const LinkOutlined = compatIcon(Link);
export const LoadingOutlined = compatIcon(Loader);
export const LockOutlined = compatIcon(Lock);
export const MinusOutlined = compatIcon(Minus);
export const PlusOutlined = compatIcon(Plus);
export const PictureOutlined = compatIcon(Image);
export const PushpinFilled = compatIcon(Pin);
export const PushpinOutlined = compatIcon(Pin);
export const ReloadOutlined = compatIcon(Sync);
export const SearchOutlined = compatIcon(Search);
export const SettingOutlined = compatIcon(Settings);
export const SyncOutlined = compatIcon(Sync);
export const ThunderboltOutlined = compatIcon(Zap);
export const UpOutlined = compatIcon(ChevronUp);
export const UploadOutlined = compatIcon(Upload);
