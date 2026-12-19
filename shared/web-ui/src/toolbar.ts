// 工具条领域按钮的配置契约。公共按钮（撤销/重做/适应/居中/导出/缩放/AI）
// 由 Toolbar.vue 内建，各 app 只提供自己特有的按钮与菜单。

export interface ToolbarMenuItem {
  key: string;
  title: string;
  // icons/grid 菜单用图标；list 菜单的图标可选
  icon?: string;
  iconSize?: string;
  iconStroke?: string;
  selected?: boolean;
  // list 菜单项的文字
  label?: string;
}

export interface ToolbarAction {
  id: string;
  icon: string;
  iconStroke?: string;
  title: string;
  disabled?: boolean;
  onClick?: () => void;
  menu?: {
    id: string;
    variant: "icons" | "grid" | "list";
    items: ToolbarMenuItem[];
    onSelect: (key: string) => void;
    minWidth?: string;
  };
}
