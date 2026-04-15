# -*- coding: utf-8 -*-
"""
沈阳建筑大学硕士研究生学位论文格式规范配置
基于《沈阳建筑大学硕士研究生学位论文撰写规范——学术学位》
"""

from docx.shared import Pt, Cm, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.enum.style import WD_STYLE_TYPE

# ========== 页面设置 ==========
PAGE_SETTINGS = {
    'top_margin': Cm(3.5),
    'bottom_margin': Cm(2.5),
    'left_margin': Cm(2.5),
    'right_margin': Cm(2.5),
    'header_distance': Cm(2.2),
    'footer_distance': Cm(2.2),
}

# ========== 行距设置 ==========
LINE_SPACING = {
    'normal': 1.25,      # 正文行距
    'title': 1.25,       # 标题行距
    'single': 1.0,       # 单倍行距
    'one_half': 1.5,     # 1.5倍行距
}

# ========== 字体设置 ==========
FONTS = {
    'chinese_normal': '宋体',
    'chinese_title': '黑体',
    'chinese_bold': '宋体',
    'english': 'Times New Roman',
    'keyword_chinese': '仿宋_GB2312',
}

# ========== 字号映射 (磅值) ==========
FONT_SIZES = {
    '初号': Pt(42),
    '小初': Pt(36),
    '一号': Pt(26),
    '小一': Pt(24),
    '二号': Pt(22),
    '小二': Pt(18),
    '三号': Pt(16),
    '小三': Pt(15),
    '四号': Pt(14),
    '小四': Pt(12),
    '五号': Pt(10.5),
    '小五': Pt(9),
    '六号': Pt(7.5),
}

# ========== 标题样式 ==========
HEADING_STYLES = {
    1: {  # 一级标题（章）
        'font_name_cn': '黑体',
        'font_name_en': 'Times New Roman',
        'font_size': FONT_SIZES['三号'],
        'bold': True,
        'alignment': WD_ALIGN_PARAGRAPH.CENTER,
        'space_before': Pt(16),  # 段前1行
        'space_after': Pt(16),   # 段后1行
        'line_spacing': 1.25,
    },
    2: {  # 二级标题（条）
        'font_name_cn': '宋体',
        'font_name_en': 'Times New Roman',
        'font_size': FONT_SIZES['四号'],
        'bold': True,
        'alignment': WD_ALIGN_PARAGRAPH.LEFT,
        'space_before': Pt(8),   # 段前0.5行
        'space_after': Pt(8),    # 段后0.5行
        'line_spacing': 1.25,
    },
    3: {  # 三级标题（款）
        'font_name_cn': '宋体',
        'font_name_en': 'Times New Roman',
        'font_size': FONT_SIZES['小四'],
        'bold': True,
        'alignment': WD_ALIGN_PARAGRAPH.LEFT,
        'space_before': Pt(8),
        'space_after': Pt(8),
        'line_spacing': 1.25,
    },
    4: {  # 四级标题（项）
        'font_name_cn': '宋体',
        'font_name_en': 'Times New Roman',
        'font_size': FONT_SIZES['小四'],
        'bold': False,
        'alignment': WD_ALIGN_PARAGRAPH.LEFT,
        'space_before': Pt(0),
        'space_after': Pt(0),
        'line_spacing': 1.25,
        'first_line_indent': Cm(0.85),  # 缩进2字符
    },
}

# ========== 正文样式 ==========
BODY_STYLE = {
    'font_name_cn': '宋体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['小四'],
    'bold': False,
    'alignment': WD_ALIGN_PARAGRAPH.JUSTIFY,
    'space_before': Pt(0),
    'space_after': Pt(0),
    'line_spacing': 1.25,
    'first_line_indent': Cm(0.85),  # 首行缩进2字符
}

# ========== 摘要样式 ==========
ABSTRACT_TITLE_STYLE = {
    'font_name_cn': '黑体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['三号'],
    'bold': True,
    'alignment': WD_ALIGN_PARAGRAPH.CENTER,
    'space_before': Pt(32),  # 段前2行
    'space_after': Pt(32),   # 段后2行
    'line_spacing': 1.0,
}

ABSTRACT_BODY_STYLE = {
    'font_name_cn': '宋体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['小四'],
    'bold': False,
    'alignment': WD_ALIGN_PARAGRAPH.JUSTIFY,
    'space_before': Pt(0),
    'space_after': Pt(0),
    'line_spacing': 1.25,
}

KEYWORD_STYLE = {
    'label_font_cn': '黑体',
    'content_font_cn': '仿宋_GB2312',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['小四'],
    'bold': False,
    'alignment': WD_ALIGN_PARAGRAPH.LEFT,
    'space_before': Pt(16),  # 段前1行
    'line_spacing': 1.25,
}

# ========== 图表样式 ==========
FIGURE_CAPTION_STYLE = {
    'font_name_cn': '宋体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['五号'],
    'bold': False,
    'alignment': WD_ALIGN_PARAGRAPH.CENTER,
    'line_spacing': 1.25,
}

TABLE_CAPTION_STYLE = {
    'font_name_cn': '宋体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['五号'],
    'bold': False,
    'alignment': WD_ALIGN_PARAGRAPH.CENTER,
    'line_spacing': 1.25,
}

TABLE_CONTENT_STYLE = {
    'font_name_cn': '宋体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['五号'],
    'bold': False,
    'alignment': WD_ALIGN_PARAGRAPH.CENTER,
    'line_spacing': 1.0,
}

# ========== 参考文献样式 ==========
REFERENCE_TITLE_STYLE = {
    'font_name_cn': '黑体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['三号'],
    'bold': True,
    'alignment': WD_ALIGN_PARAGRAPH.CENTER,
    'space_before': Pt(16),
    'space_after': Pt(16),
    'line_spacing': 1.25,
}

REFERENCE_ITEM_STYLE = {
    'font_name_cn': '宋体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['五号'],
    'bold': False,
    'alignment': WD_ALIGN_PARAGRAPH.LEFT,
    'line_spacing': 1.25,
    'hanging_indent': Cm(0.74),  # 悬挂缩进
}

# ========== 页眉页脚样式 ==========
HEADER_STYLE = {
    'font_name_cn': '宋体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['五号'],
    'alignment': WD_ALIGN_PARAGRAPH.DISTRIBUTE,
    'line_spacing': 1.0,
}

FOOTER_STYLE = {
    'font_name_cn': 'Times New Roman',
    'font_size': FONT_SIZES['小五'],
    'line_spacing': 1.0,
}

# ========== 目录样式 ==========
TOC_TITLE_STYLE = {
    'font_name_cn': '黑体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['三号'],
    'bold': True,
    'alignment': WD_ALIGN_PARAGRAPH.CENTER,
    'space_before': Pt(16),
    'space_after': Pt(16),
    'line_spacing': 1.5,
}

TOC_ITEM_STYLE = {
    'font_name_cn': '宋体',
    'font_name_en': 'Times New Roman',
    'font_size': FONT_SIZES['小四'],
    'bold': True,
    'alignment': WD_ALIGN_PARAGRAPH.DISTRIBUTE,
    'line_spacing': 1.25,
}

# ========== 论文结构标识 ==========
STRUCTURE_MARKERS = {
    'abstract_cn': ['摘要', '摘 要'],
    'abstract_en': ['Abstract', 'ABSTRACT'],
    'keywords_cn': ['关键词', '关键词：', '关键词:'],
    'keywords_en': ['Keywords', 'Keywords:', 'Key words', 'KEY WORDS'],
    'toc': ['目录', '目 录'],
    'toc_en': ['Contents', 'CONTENTS'],
    'references': ['参考文献', '参 考 文 献'],
    'appendix': ['附录', '附 录'],
    'acknowledgements': ['致谢', '致 谢'],
    'author_intro': ['作者简介', '作者简历'],
    'achievements': ['攻读硕士学位期间获得的学术成果', '学术成果'],
}

# ========== 章节编号正则表达式 ==========
import re

HEADING_PATTERNS = {
    1: re.compile(r'^(\d+)\s+(.+)$'),                    # 1 绪论
    2: re.compile(r'^(\d+\.\d+)\s*(.+)$'),               # 1.1 研究背景
    3: re.compile(r'^(\d+\.\d+\.\d+)\s*(.+)$'),          # 1.1.1 具体内容
    4: re.compile(r'^(\d+\.\d+\.\d+\.\d+)\s*(.+)$'),     # 1.1.1.1 子项
}

# 特殊章节（无编号）
SPECIAL_SECTIONS = [
    '摘要', '摘 要', 'Abstract', 'ABSTRACT',
    '目录', '目 录', 'Contents', 'CONTENTS',
    '参考文献', '参 考 文 献',
    '附录', '致谢', '致 谢',
    '作者简介', '作者简历',
]

# 图表编号正则
FIGURE_PATTERN = re.compile(r'^图\s*(\d+)[.\-](\d+)\s*(.*)$')
TABLE_PATTERN = re.compile(r'^表\s*(\d+)[.\-](\d+)\s*(.*)$')
EQUATION_PATTERN = re.compile(r'\((\d+)[.\-](\d+)\)$')

# 参考文献编号正则
REFERENCE_PATTERN = re.compile(r'^\[(\d+)\]\s*(.+)$')
