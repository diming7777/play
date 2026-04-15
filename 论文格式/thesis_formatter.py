#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
沈阳建筑大学硕士学位论文格式调整工具
主程序入口

使用方法:
    python thesis_formatter.py <输入文件.docx>
    python thesis_formatter.py <输入文件.docx> <输出文件.docx>
"""

import os
import sys
from datetime import datetime

try:
    from docx import Document
except ImportError:
    print("错误: 请先安装 python-docx 库")
    print("运行: pip install python-docx")
    sys.exit(1)

from document_parser import ThesisParser
from format_engine import FormatEngine, create_formatted_document


def print_banner():
    """打印程序横幅"""
    banner = """
╔═══════════════════════════════════════════════════════════════════╗
║           沈阳建筑大学硕士学位论文格式调整工具 v1.0              ║
║     基于《硕士研究生学位论文撰写规范——学术学位》                ║
╚═══════════════════════════════════════════════════════════════════╝
"""
    print(banner)


def print_usage():
    """打印使用说明"""
    usage = """
使用方法:
    python thesis_formatter.py <输入文件.docx>
    python thesis_formatter.py <输入文件.docx> <输出文件.docx>

示例:
    python thesis_formatter.py 我的论文.docx
    python thesis_formatter.py 我的论文.docx 格式化后的论文.docx

功能说明:
    - 自动调整页边距 (上3.5cm 下2.5cm 左右2.5cm)
    - 格式化各级标题 (一级黑体三号居中，二级宋体四号加粗等)
    - 格式化正文 (小四宋体，1.25倍行距，首行缩进2字符)
    - 格式化图表标题
    - 格式化参考文献
    - 设置页眉页脚
"""
    print(usage)


def analyze_document(doc_path):
    """分析文档结构"""
    print("\n" + "=" * 60)
    print("📊 文档分析")
    print("=" * 60)
    
    parser = ThesisParser(doc_path)
    structure = parser.parse()
    stats = parser.get_statistics()
    
    if stats:
        print(f"\n文档统计:")
        print(f"  📄 总段落数: {stats['total_paragraphs']}")
        print(f"  📝 预估字数: {stats['estimated_words']}")
        print(f"  📑 章节数量: {stats['total_chapters']}")
        print(f"  📋 小节数量: {stats['total_sections']}")
        print(f"  🖼️  图片数量: {stats['total_figures']}")
        print(f"  📊 表格数量: {stats['total_tables']}")
        print(f"  📚 参考文献: {stats['total_references']}")
    
    if structure['chapters']:
        print(f"\n论文结构:")
        for chapter in structure['chapters'][:15]:  # 只显示前15个
            indent = "  " * chapter['level']
            print(f"  {indent}{chapter['number']} {chapter['title']}")
        if len(structure['chapters']) > 15:
            print(f"  ... (共 {len(structure['chapters'])} 个章节)")
    
    return structure, stats


def format_document(input_path, output_path=None):
    """格式化文档"""
    print("\n" + "=" * 60)
    print("🔧 开始格式化")
    print("=" * 60)
    
    output_path, report = create_formatted_document(input_path, output_path)
    
    return output_path


def generate_report(input_path, output_path, stats, report_content=""):
    """生成格式检查报告"""
    report_path = output_path.replace('.docx', '_report.txt')
    
    with open(report_path, 'w', encoding='utf-8') as f:
        f.write("=" * 60 + "\n")
        f.write("沈阳建筑大学硕士学位论文 - 格式调整报告\n")
        f.write("=" * 60 + "\n\n")
        
        f.write(f"输入文件: {input_path}\n")
        f.write(f"输出文件: {output_path}\n")
        f.write(f"生成时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n\n")
        
        f.write("-" * 40 + "\n")
        f.write("文档统计\n")
        f.write("-" * 40 + "\n")
        if stats:
            for key, value in stats.items():
                f.write(f"  {key}: {value}\n")
        
        f.write("\n" + "-" * 40 + "\n")
        f.write("格式调整记录\n")
        f.write("-" * 40 + "\n")
        f.write(report_content if report_content else "格式调整已完成\n")
        
        f.write("\n" + "-" * 40 + "\n")
        f.write("格式规范要点\n")
        f.write("-" * 40 + "\n")
        f.write("""
✅ 页边距: 上3.5cm 下2.5cm 左右2.5cm
✅ 正文: 小四号宋体，1.25倍行距，首行缩进2字符
✅ 一级标题: 三号黑体，居中，段前段后各1行
✅ 二级标题: 四号宋体加粗，左对齐，段前段后各0.5行
✅ 三级标题: 小四号宋体加粗，左对齐
✅ 图表标题: 五号宋体
✅ 参考文献: 五号宋体，左对齐

⚠️ 请手动检查以下内容:
   - 封面信息是否正确
   - 目录页码是否正确
   - 图表编号是否连续
   - 参考文献格式是否符合GB/T 7714-2009
   - 页眉页脚内容是否正确
""")
    
    return report_path


def main():
    """主函数"""
    print_banner()
    
    # 检查参数
    if len(sys.argv) < 2:
        print_usage()
        sys.exit(0)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2] if len(sys.argv) > 2 else None
    
    # 检查输入文件
    if not os.path.exists(input_path):
        print(f"❌ 错误: 文件不存在 - {input_path}")
        sys.exit(1)
    
    if not input_path.endswith('.docx'):
        print(f"❌ 错误: 仅支持 .docx 格式文件")
        sys.exit(1)
    
    # 设置输出路径
    if output_path is None:
        base_name = os.path.splitext(input_path)[0]
        output_path = f"{base_name}_formatted.docx"
    
    print(f"📂 输入文件: {input_path}")
    print(f"📂 输出文件: {output_path}")
    
    # 分析文档
    structure, stats = analyze_document(input_path)
    
    # 格式化文档
    format_document(input_path, output_path)
    
    # 生成报告
    report_path = generate_report(input_path, output_path, stats)
    
    # 完成提示
    print("\n" + "=" * 60)
    print("✅ 格式调整完成!")
    print("=" * 60)
    print(f"\n📄 格式化文档: {output_path}")
    print(f"📋 格式报告:   {report_path}")
    print("\n⚠️  请打开文档检查格式是否正确，并手动调整以下内容:")
    print("   1. 封面和扉页信息")
    print("   2. 目录页码")
    print("   3. 图表交叉引用")
    print("   4. 页眉中的章节标题")


if __name__ == '__main__':
    main()
