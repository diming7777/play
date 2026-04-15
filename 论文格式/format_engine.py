# -*- coding: utf-8 -*-
"""
格式调整引擎 - 应用论文格式规范
"""

from docx import Document
from docx.shared import Pt, Cm, Inches, RGBColor
from docx.oxml.ns import qn, nsmap
from docx.oxml import OxmlElement
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.style import WD_STYLE_TYPE

from format_config import (
    PAGE_SETTINGS, HEADING_STYLES, BODY_STYLE,
    ABSTRACT_TITLE_STYLE, ABSTRACT_BODY_STYLE, KEYWORD_STYLE,
    FIGURE_CAPTION_STYLE, TABLE_CAPTION_STYLE, TABLE_CONTENT_STYLE,
    REFERENCE_TITLE_STYLE, REFERENCE_ITEM_STYLE,
    HEADER_STYLE, FOOTER_STYLE,
    TOC_TITLE_STYLE, TOC_ITEM_STYLE,
    HEADING_PATTERNS, STRUCTURE_MARKERS, SPECIAL_SECTIONS,
    FIGURE_PATTERN, TABLE_PATTERN, REFERENCE_PATTERN,
    FONTS, FONT_SIZES
)


class FormatEngine:
    """格式调整引擎"""
    
    def __init__(self, document):
        self.document = document
        self.report = []  # 格式检查报告
        
    def format_all(self):
        """执行完整格式化"""
        self._log("开始格式化文档...")
        
        # 1. 设置页面
        self.set_page_settings()
        
        # 2. 创建样式
        self.create_styles()
        
        # 3. 格式化段落
        self.format_paragraphs()
        
        # 4. 格式化表格
        self.format_tables()
        
        # 5. 设置页眉页脚
        self.setup_headers_footers()
        
        self._log("格式化完成！")
        return self.document
    
    def _log(self, message):
        """记录日志"""
        self.report.append(message)
        print(message)
    
    def set_page_settings(self):
        """设置页面参数"""
        self._log("设置页面参数...")
        
        for section in self.document.sections:
            section.top_margin = PAGE_SETTINGS['top_margin']
            section.bottom_margin = PAGE_SETTINGS['bottom_margin']
            section.left_margin = PAGE_SETTINGS['left_margin']
            section.right_margin = PAGE_SETTINGS['right_margin']
            section.header_distance = PAGE_SETTINGS['header_distance']
            section.footer_distance = PAGE_SETTINGS['footer_distance']
        
        self._log(f"  页边距设置完成: 上{3.5}cm 下{2.5}cm 左{2.5}cm 右{2.5}cm")
    
    def create_styles(self):
        """创建自定义样式"""
        self._log("创建自定义样式...")
        styles = self.document.styles
        
        # 创建标题样式
        for level, config in HEADING_STYLES.items():
            style_name = f'Thesis Heading {level}'
            try:
                style = styles.add_style(style_name, WD_STYLE_TYPE.PARAGRAPH)
            except ValueError:
                style = styles[style_name]
            
            self._apply_paragraph_style(style, config)
            self._log(f"  创建样式: {style_name}")
        
        # 创建正文样式
        try:
            body_style = styles.add_style('Thesis Body', WD_STYLE_TYPE.PARAGRAPH)
        except ValueError:
            body_style = styles['Thesis Body']
        self._apply_paragraph_style(body_style, BODY_STYLE)
        self._log("  创建样式: Thesis Body")
        
        # 创建参考文献样式
        try:
            ref_style = styles.add_style('Thesis Reference', WD_STYLE_TYPE.PARAGRAPH)
        except ValueError:
            ref_style = styles['Thesis Reference']
        self._apply_paragraph_style(ref_style, REFERENCE_ITEM_STYLE)
        self._log("  创建样式: Thesis Reference")
    
    def _apply_paragraph_style(self, style, config):
        """应用段落样式配置"""
        font = style.font
        pf = style.paragraph_format
        
        # 字体设置
        font.size = config.get('font_size', FONT_SIZES['小四'])
        font.bold = config.get('bold', False)
        font.name = config.get('font_name_en', 'Times New Roman')
        
        # 设置中文字体
        r = style.element.rPr
        if r is None:
            r = OxmlElement('w:rPr')
            style.element.append(r)
        rFonts = r.find(qn('w:rFonts'))
        if rFonts is None:
            rFonts = OxmlElement('w:rFonts')
            r.append(rFonts)
        rFonts.set(qn('w:eastAsia'), config.get('font_name_cn', '宋体'))
        
        # 段落格式
        pf.alignment = config.get('alignment', WD_ALIGN_PARAGRAPH.JUSTIFY)
        pf.space_before = config.get('space_before', Pt(0))
        pf.space_after = config.get('space_after', Pt(0))
        pf.line_spacing = config.get('line_spacing', 1.25)
        
        if 'first_line_indent' in config:
            pf.first_line_indent = config['first_line_indent']
    
    def format_paragraphs(self):
        """格式化所有段落"""
        self._log("格式化段落...")
        
        current_section = None
        formatted_count = 0
        
        for para in self.document.paragraphs:
            text = para.text.strip()
            if not text:
                continue
            
            # 检测章节类型
            section_type = self._detect_section_type(text)
            if section_type:
                current_section = section_type
                self._format_section_title(para, section_type)
                formatted_count += 1
                continue
            
            # 检测标题级别
            heading_level = self._detect_heading_level(text)
            if heading_level:
                level, number, title = heading_level
                self._format_heading(para, level)
                formatted_count += 1
                continue
            
            # 检测图表标题
            if FIGURE_PATTERN.match(text) or TABLE_PATTERN.match(text):
                self._format_caption(para, 'figure' if FIGURE_PATTERN.match(text) else 'table')
                formatted_count += 1
                continue
            
            # 检测参考文献
            if current_section == 'references' and REFERENCE_PATTERN.match(text):
                self._format_reference(para)
                formatted_count += 1
                continue
            
            # 普通正文
            self._format_body(para)
            formatted_count += 1
        
        self._log(f"  格式化了 {formatted_count} 个段落")
    
    def _detect_section_type(self, text):
        """检测特殊章节"""
        for section_type, markers in STRUCTURE_MARKERS.items():
            for marker in markers:
                if text == marker:
                    return section_type
        return None
    
    def _detect_heading_level(self, text):
        """检测标题级别"""
        for special in SPECIAL_SECTIONS:
            if text == special:
                return None
        
        for level, pattern in HEADING_PATTERNS.items():
            match = pattern.match(text)
            if match:
                return (level, match.group(1), match.group(2))
        return None
    
    def _format_section_title(self, para, section_type):
        """格式化特殊章节标题"""
        config = ABSTRACT_TITLE_STYLE if section_type in ['abstract_cn', 'abstract_en'] else HEADING_STYLES[1]
        self._apply_format_to_paragraph(para, config)
    
    def _format_heading(self, para, level):
        """格式化标题"""
        config = HEADING_STYLES.get(level, HEADING_STYLES[1])
        self._apply_format_to_paragraph(para, config)
    
    def _format_body(self, para):
        """格式化正文"""
        self._apply_format_to_paragraph(para, BODY_STYLE)
    
    def _format_caption(self, para, caption_type):
        """格式化图表标题"""
        config = FIGURE_CAPTION_STYLE if caption_type == 'figure' else TABLE_CAPTION_STYLE
        self._apply_format_to_paragraph(para, config)
    
    def _format_reference(self, para):
        """格式化参考文献"""
        self._apply_format_to_paragraph(para, REFERENCE_ITEM_STYLE)
    
    def _apply_format_to_paragraph(self, para, config):
        """应用格式到段落"""
        pf = para.paragraph_format
        
        # 段落格式
        pf.alignment = config.get('alignment', WD_ALIGN_PARAGRAPH.JUSTIFY)
        pf.space_before = config.get('space_before', Pt(0))
        pf.space_after = config.get('space_after', Pt(0))
        pf.line_spacing = config.get('line_spacing', 1.25)
        
        if 'first_line_indent' in config:
            pf.first_line_indent = config['first_line_indent']
        else:
            pf.first_line_indent = None
        
        # 字体格式
        for run in para.runs:
            run.font.size = config.get('font_size', FONT_SIZES['小四'])
            run.font.bold = config.get('bold', False)
            run.font.name = config.get('font_name_en', 'Times New Roman')
            
            # 设置中文字体
            r = run._element.rPr
            if r is None:
                r = OxmlElement('w:rPr')
                run._element.append(r)
            rFonts = r.find(qn('w:rFonts'))
            if rFonts is None:
                rFonts = OxmlElement('w:rFonts')
                r.append(rFonts)
            rFonts.set(qn('w:eastAsia'), config.get('font_name_cn', '宋体'))
    
    def format_tables(self):
        """格式化表格"""
        self._log("格式化表格...")
        
        for table_idx, table in enumerate(self.document.tables):
            table.alignment = WD_TABLE_ALIGNMENT.CENTER
            
            for row_idx, row in enumerate(table.rows):
                for cell in row.cells:
                    for para in cell.paragraphs:
                        self._apply_format_to_paragraph(para, TABLE_CONTENT_STYLE)
            
        self._log(f"  格式化了 {len(self.document.tables)} 个表格")
    
    def setup_headers_footers(self):
        """设置页眉页脚"""
        self._log("设置页眉页脚...")
        
        for section in self.document.sections:
            # 页眉
            header = section.header
            if header.paragraphs:
                for para in header.paragraphs:
                    para.alignment = WD_ALIGN_PARAGRAPH.DISTRIBUTE
                    for run in para.runs:
                        run.font.size = FONT_SIZES['五号']
                        run.font.name = 'Times New Roman'
            
            # 页脚
            footer = section.footer
            if footer.paragraphs:
                for para in footer.paragraphs:
                    for run in para.runs:
                        run.font.size = FONT_SIZES['小五']
                        run.font.name = 'Times New Roman'
        
        self._log("  页眉页脚设置完成")
    
    def get_report(self):
        """获取格式化报告"""
        return '\n'.join(self.report)


def create_formatted_document(input_path, output_path=None):
    """创建格式化文档"""
    # 加载文档
    doc = Document(input_path)
    
    # 创建格式引擎并执行格式化
    engine = FormatEngine(doc)
    formatted_doc = engine.format_all()
    
    # 保存文档
    if output_path is None:
        output_path = input_path.replace('.docx', '_formatted.docx')
    
    formatted_doc.save(output_path)
    
    return output_path, engine.get_report()


if __name__ == '__main__':
    import sys
    if len(sys.argv) > 1:
        input_file = sys.argv[1]
        output_file = sys.argv[2] if len(sys.argv) > 2 else None
        
        output_path, report = create_formatted_document(input_file, output_file)
        print(f"\n格式化文档已保存至: {output_path}")
