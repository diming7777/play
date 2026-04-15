# -*- coding: utf-8 -*-
"""
文档解析器 - 解析论文结构
"""

import re
from docx import Document
from docx.oxml.ns import qn
from format_config import (
    HEADING_PATTERNS, STRUCTURE_MARKERS, SPECIAL_SECTIONS,
    FIGURE_PATTERN, TABLE_PATTERN, REFERENCE_PATTERN
)


class ThesisParser:
    """论文结构解析器"""
    
    def __init__(self, doc_path):
        self.doc_path = doc_path
        self.document = None
        self.structure = {
            'abstract_cn': [],
            'keywords_cn': [],
            'abstract_en': [],
            'keywords_en': [],
            'toc': [],
            'chapters': [],
            'references': [],
            'appendix': [],
            'acknowledgements': [],
            'author_intro': [],
            'achievements': [],
            'figures': [],
            'tables': [],
            'equations': [],
        }
        
    def load_document(self):
        """加载文档"""
        try:
            self.document = Document(self.doc_path)
            return True
        except Exception as e:
            print(f"加载文档失败: {e}")
            return False
    
    def parse(self):
        """解析文档结构"""
        if not self.document:
            if not self.load_document():
                return None
        
        current_section = None
        current_chapter = None
        
        for para_idx, para in enumerate(self.document.paragraphs):
            text = para.text.strip()
            if not text:
                continue
            
            # 检测特殊章节
            section_type = self._detect_section_type(text)
            if section_type:
                current_section = section_type
                continue
            
            # 检测章节标题
            heading_level = self._detect_heading_level(text)
            if heading_level:
                level, number, title = heading_level
                chapter_info = {
                    'index': para_idx,
                    'level': level,
                    'number': number,
                    'title': title,
                    'text': text,
                }
                self.structure['chapters'].append(chapter_info)
                if level == 1:
                    current_chapter = number
                continue
            
            # 检测图表
            self._detect_figures_tables(text, para_idx, current_chapter)
            
            # 检测参考文献
            if current_section == 'references':
                ref_match = REFERENCE_PATTERN.match(text)
                if ref_match:
                    self.structure['references'].append({
                        'index': para_idx,
                        'number': ref_match.group(1),
                        'content': ref_match.group(2),
                    })
        
        return self.structure
    
    def _detect_section_type(self, text):
        """检测特殊章节类型"""
        for section_type, markers in STRUCTURE_MARKERS.items():
            for marker in markers:
                if text == marker or text.startswith(marker):
                    return section_type
        return None
    
    def _detect_heading_level(self, text):
        """检测标题级别"""
        # 跳过特殊章节
        for special in SPECIAL_SECTIONS:
            if text == special:
                return None
        
        # 匹配编号标题
        for level, pattern in HEADING_PATTERNS.items():
            match = pattern.match(text)
            if match:
                return (level, match.group(1), match.group(2))
        
        return None
    
    def _detect_figures_tables(self, text, para_idx, current_chapter):
        """检测图表"""
        # 图
        fig_match = FIGURE_PATTERN.match(text)
        if fig_match:
            self.structure['figures'].append({
                'index': para_idx,
                'chapter': fig_match.group(1),
                'number': fig_match.group(2),
                'caption': fig_match.group(3),
            })
        
        # 表
        table_match = TABLE_PATTERN.match(text)
        if table_match:
            self.structure['tables'].append({
                'index': para_idx,
                'chapter': table_match.group(1),
                'number': table_match.group(2),
                'caption': table_match.group(3),
            })
    
    def get_paragraphs(self):
        """获取所有段落"""
        if self.document:
            return self.document.paragraphs
        return []
    
    def get_tables(self):
        """获取所有表格"""
        if self.document:
            return self.document.tables
        return []
    
    def get_statistics(self):
        """获取文档统计信息"""
        if not self.document:
            return None
        
        stats = {
            'total_paragraphs': len(self.document.paragraphs),
            'total_tables': len(self.document.tables),
            'total_chapters': len([c for c in self.structure['chapters'] if c['level'] == 1]),
            'total_sections': len([c for c in self.structure['chapters'] if c['level'] == 2]),
            'total_figures': len(self.structure['figures']),
            'total_table_captions': len(self.structure['tables']),
            'total_references': len(self.structure['references']),
        }
        
        # 计算字数（粗略）
        total_chars = sum(len(p.text) for p in self.document.paragraphs)
        stats['total_chars'] = total_chars
        stats['estimated_words'] = total_chars  # 中文按字数计算
        
        return stats


def parse_txt_file(txt_path):
    """解析纯文本文件"""
    structure = {
        'paragraphs': [],
        'chapters': [],
        'references': [],
    }
    
    try:
        with open(txt_path, 'r', encoding='utf-8') as f:
            lines = f.readlines()
    except UnicodeDecodeError:
        with open(txt_path, 'r', encoding='gbk') as f:
            lines = f.readlines()
    
    current_section = None
    
    for idx, line in enumerate(lines):
        text = line.strip()
        if not text:
            continue
        
        structure['paragraphs'].append({
            'index': idx,
            'text': text,
        })
        
        # 检测标题
        for level, pattern in HEADING_PATTERNS.items():
            match = pattern.match(text)
            if match:
                structure['chapters'].append({
                    'index': idx,
                    'level': level,
                    'number': match.group(1),
                    'title': match.group(2),
                })
                break
        
        # 检测参考文献
        ref_match = REFERENCE_PATTERN.match(text)
        if ref_match:
            structure['references'].append({
                'index': idx,
                'number': ref_match.group(1),
                'content': ref_match.group(2),
            })
    
    return structure


if __name__ == '__main__':
    # 测试解析器
    import sys
    if len(sys.argv) > 1:
        parser = ThesisParser(sys.argv[1])
        structure = parser.parse()
        stats = parser.get_statistics()
        
        print("=" * 50)
        print("文档统计信息:")
        print("=" * 50)
        for key, value in stats.items():
            print(f"  {key}: {value}")
        
        print("\n章节结构:")
        for chapter in structure['chapters']:
            indent = "  " * (chapter['level'] - 1)
            print(f"{indent}{chapter['number']} {chapter['title']}")
