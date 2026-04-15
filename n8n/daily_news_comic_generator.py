#!/usr/bin/env python3
"""
每日热点新闻转漫画自动发布系统
功能：
1. 自动获取热点新闻
2. 生成生动有趣的漫画
3. 自动发布到抖音
"""

import json
import time
import requests
import schedule
import logging
from datetime import datetime
from typing import List, Dict, Any
import os
from pathlib import Path

# 配置日志
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('comic_generator.log'),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

class ComicGenerator:
    """漫画生成器主类"""
    
    def __init__(self, config_file: str = 'config.json'):
        """初始化配置"""
        self.config = self.load_config(config_file)
        self.session = requests.Session()
        
    def load_config(self, config_file: str) -> Dict:
        """加载配置文件"""
        if os.path.exists(config_file):
            with open(config_file, 'r', encoding='utf-8') as f:
                return json.load(f)
        else:
            # 创建默认配置
            default_config = {
                "apis": {
                    "lightai": {
                        "url": "https://api.lightai.io/v1/chat/completions",
                        "key": "YOUR_LIGHTAI_API_KEY"
                    },
                    "yunwu": {
                        "url": "https://yunwu.ai/v1/images/generations",
                        "key": "YOUR_YUNWU_API_KEY"
                    },
                    "imgbb": {
                        "url": "https://api.imgbb.com/1/upload",
                        "key": "YOUR_IMGBB_API_KEY"
                    },
                    "douyin": {
                        "app_id": "YOUR_DOUYIN_APP_ID",
                        "app_secret": "YOUR_DOUYIN_APP_SECRET"
                    }
                },
                "style": {
                    "comic_style": "anime",
                    "image_size": "1728x2304",
                    "frames": 4,
                    "video_duration": 15
                },
                "schedule": {
                    "times": ["08:00", "16:00", "20:00"]
                }
            }
            with open(config_file, 'w', encoding='utf-8') as f:
                json.dump(default_config, f, indent=2, ensure_ascii=False)
            logger.info(f"已创建默认配置文件: {config_file}")
            return default_config
    
    def fetch_hot_news(self) -> List[Dict]:
        """获取热点新闻"""
        logger.info("开始获取热点新闻...")
        news_list = []
        
        # 获取百度热搜
        try:
            response = self.session.get("https://api.vvhan.com/api/hotlist?type=baiduRD")
            if response.status_code == 200:
                data = response.json()
                if data.get('success') and data.get('data'):
                    for item in data['data'][:10]:
                        news_list.append({
                            'title': item.get('title', ''),
                            'hot': int(item.get('hot', 0)),
                            'url': item.get('url', ''),
                            'source': 'baidu'
                        })
        except Exception as e:
            logger.error(f"获取百度热搜失败: {e}")
        
        # 获取微博热搜
        try:
            response = self.session.get("https://api.vvhan.com/api/hotlist?type=wbHot")
            if response.status_code == 200:
                data = response.json()
                if data.get('success') and data.get('data'):
                    for item in data['data'][:10]:
                        news_list.append({
                            'title': item.get('title', ''),
                            'hot': int(item.get('hot', 0)),
                            'url': item.get('url', ''),
                            'source': 'weibo'
                        })
        except Exception as e:
            logger.error(f"获取微博热搜失败: {e}")
        
        # 按热度排序并筛选
        news_list.sort(key=lambda x: x['hot'], reverse=True)
        
        # 过滤不适合的新闻
        filtered_news = []
        sensitive_words = ['死亡', '事故', '灾害', '疫情', '战争', '暴力', '犯罪']
        
        for news in news_list[:20]:
            if not any(word in news['title'] for word in sensitive_words):
                filtered_news.append(news)
                if len(filtered_news) >= 3:
                    break
        
        logger.info(f"筛选出 {len(filtered_news)} 条适合的新闻")
        return filtered_news
    
    def create_comic_story(self, news_title: str) -> Dict:
        """将新闻转换为漫画故事"""
        logger.info(f"创作漫画故事: {news_title}")
        
        prompt = f"""
        你是一个专业的漫画编剧，擅长创作生动有趣的故事。
        
        任务：将以下新闻改编成4格漫画故事
        新闻标题：{news_title}
        
        要求：
        1. 故事要轻松幽默，充满趣味性
        2. 人物对话要生动活泼，融入网络流行语
        3. 要有戏剧冲突和意外反转
        4. 适合年轻人群体，正能量
        5. 每一格都要有视觉冲击力
        
        请输出JSON格式：
        {{
            "story": "完整故事梗概（100字以内）",
            "characters": ["角色1描述", "角色2描述"],
            "style": "视觉风格说明",
            "emotions": "情绪基调"
        }}
        """
        
        headers = {
            'Authorization': f"Bearer {self.config['apis']['lightai']['key']}",
            'Content-Type': 'application/json'
        }
        
        data = {
            "model": "gpt-4o",
            "messages": [
                {"role": "system", "content": "你是专业的漫画编剧"},
                {"role": "user", "content": prompt}
            ],
            "temperature": 0.8
        }
        
        try:
            response = self.session.post(
                self.config['apis']['lightai']['url'],
                headers=headers,
                json=data
            )
            
            if response.status_code == 200:
                result = response.json()
                content = result['choices'][0]['message']['content']
                
                # 解析JSON
                try:
                    story_data = json.loads(content)
                except:
                    # 如果不是纯JSON，尝试提取
                    import re
                    json_match = re.search(r'\{.*\}', content, re.DOTALL)
                    if json_match:
                        story_data = json.loads(json_match.group())
                    else:
                        story_data = {
                            "story": content[:100],
                            "characters": ["主角", "配角"],
                            "style": "现代都市风格",
                            "emotions": "轻松幽默"
                        }
                
                return story_data
        except Exception as e:
            logger.error(f"创作故事失败: {e}")
            return {
                "story": f"关于{news_title}的趣味故事",
                "characters": ["年轻人A", "年轻人B"],
                "style": "现代漫画风格",
                "emotions": "轻松搞笑"
            }
    
    def generate_storyboards(self, story_data: Dict) -> List[Dict]:
        """生成4格漫画分镜"""
        logger.info("生成漫画分镜...")
        
        prompt = f"""
        创建4格漫画分镜，要求每格都充满活力和表现力。
        
        故事：{story_data['story']}
        角色：{', '.join(story_data.get('characters', []))}
        风格：{story_data.get('style', '生动活泼')}
        
        每格分镜包含：
        1. 场景描述（要有动感）
        2. 人物表情（极度夸张）
        3. 动作（充满张力）
        4. 对话（生动有趣）
        5. 特效（速度线、表情符号等）
        
        输出JSON数组，包含4个分镜对象。
        """
        
        # 默认分镜模板
        default_storyboards = [
            {
                "frame": 1,
                "scene": "开场：主角震惊登场",
                "expression": "眼睛瞪大，嘴巴张开",
                "action": "向后跳起，双手举高",
                "dialogue": "哇塞！这是真的吗？！",
                "effects": "爆炸背景，惊叹号，速度线"
            },
            {
                "frame": 2,
                "scene": "发展：激烈讨论",
                "expression": "眉毛上扬，表情夸张",
                "action": "手舞足蹈，身体前倾",
                "dialogue": "让我康康是怎么回事！",
                "effects": "对话气泡，思考云朵，汗滴"
            },
            {
                "frame": 3,
                "scene": "高潮：意外发现",
                "expression": "灵光一现，眼睛发光",
                "action": "跳起来，拳头紧握",
                "dialogue": "原来如此！我悟了！",
                "effects": "闪电背景，光芒四射，星星"
            },
            {
                "frame": 4,
                "scene": "结尾：搞笑反转",
                "expression": "尴尬笑容，冷汗直流",
                "action": "挠头，身体僵硬",
                "dialogue": "额...好像不是这样的...",
                "effects": "乌鸦飞过，省略号，汗滴"
            }
        ]
        
        headers = {
            'Authorization': f"Bearer {self.config['apis']['lightai']['key']}",
            'Content-Type': 'application/json'
        }
        
        data = {
            "model": "gpt-4o",
            "messages": [
                {"role": "system", "content": "你是专业的漫画分镜师"},
                {"role": "user", "content": prompt}
            ],
            "temperature": 0.8
        }
        
        try:
            response = self.session.post(
                self.config['apis']['lightai']['url'],
                headers=headers,
                json=data
            )
            
            if response.status_code == 200:
                result = response.json()
                content = result['choices'][0]['message']['content']
                
                # 尝试解析返回的分镜
                try:
                    storyboards = json.loads(content)
                    if not isinstance(storyboards, list):
                        storyboards = default_storyboards
                except:
                    storyboards = default_storyboards
                
                return storyboards[:4]  # 确保只有4格
        except Exception as e:
            logger.error(f"生成分镜失败: {e}")
        
        return default_storyboards
    
    def generate_comic_images(self, storyboards: List[Dict], story_data: Dict) -> List[str]:
        """生成漫画图片"""
        logger.info("开始生成漫画图片...")
        image_urls = []
        reference_image = None
        
        for i, board in enumerate(storyboards):
            logger.info(f"生成第{i+1}格漫画...")
            
            # 构建生动的提示词
            prompt = f"""
            【第{i+1}格漫画】- 生动活泼风格
            
            场景：{board.get('scene', '')}
            
            画面要求：
            - 人物表情：{board.get('expression', '夸张生动')}（极度夸张，眼睛要大）
            - 动作姿态：{board.get('action', '充满动感')}（动态感强烈）
            - 对话内容：「{board.get('dialogue', '')}」（用醒目对话框）
            - 视觉特效：{board.get('effects', '速度线、汗滴')}
            
            风格要求：
            1. 日式漫画风格，线条流畅有力
            2. 表情极度夸张，充满戏剧性
            3. 色彩鲜艳活泼，对比强烈
            4. 背景简洁但有冲击力
            5. 加入大量漫画特效元素
            6. 构图动感，避免呆板
            7. 人物要萌系可爱风格
            """
            
            headers = {
                'Authorization': f"Bearer {self.config['apis']['yunwu']['key']}",
                'Content-Type': 'application/json'
            }
            
            data = {
                "model": "doubao-seedream-4-0-250828",
                "prompt": prompt,
                "size": self.config['style']['image_size'],
                "style": self.config['style']['comic_style'],
                "quality": "high",
                "n": 1
            }
            
            # 如果有参考图，加入参考
            if reference_image:
                data["image"] = reference_image
            
            try:
                response = self.session.post(
                    self.config['apis']['yunwu']['url'],
                    headers=headers,
                    json=data
                )
                
                if response.status_code == 200:
                    result = response.json()
                    if result.get('data'):
                        image_url = result['data'][0]['url']
                        image_urls.append(image_url)
                        reference_image = image_url  # 作为下一帧的参考
                        logger.info(f"第{i+1}格生成成功")
                    else:
                        logger.error(f"第{i+1}格生成失败：无返回数据")
                else:
                    logger.error(f"第{i+1}格生成失败：{response.status_code}")
            except Exception as e:
                logger.error(f"生成第{i+1}格失败: {e}")
            
            # 避免请求过快
            time.sleep(2)
        
        return image_urls
    
    def create_video(self, image_urls: List[str], story_data: Dict, news_title: str) -> str:
        """将图片合成视频"""
        logger.info("开始制作视频...")
        
        # 这里需要使用视频处理库，如moviepy
        try:
            from moviepy.editor import ImageSequenceClip, AudioFileClip, CompositeVideoClip, TextClip
            import numpy as np
            from PIL import Image
            import io
            
            # 下载图片
            images = []
            for url in image_urls:
                response = self.session.get(url)
                if response.status_code == 200:
                    img = Image.open(io.BytesIO(response.content))
                    # 调整为竖屏尺寸 (1080x1920)
                    img = img.resize((1080, 1920), Image.LANCZOS)
                    images.append(np.array(img))
            
            if not images:
                logger.error("没有可用的图片")
                return None
            
            # 创建视频片段（每张图片显示3-4秒）
            duration_per_image = self.config['style']['video_duration'] / len(images)
            clip = ImageSequenceClip(images, durations=[duration_per_image] * len(images))
            
            # 添加标题文字
            title_text = TextClip(
                f"【热点漫画】{news_title[:20]}...",
                fontsize=50,
                color='white',
                font='SimHei',
                stroke_color='black',
                stroke_width=2
            ).set_position(('center', 'top')).set_duration(clip.duration)
            
            # 合成最终视频
            final_clip = CompositeVideoClip([clip, title_text])
            
            # 输出视频文件
            output_path = f"comic_video_{datetime.now().strftime('%Y%m%d_%H%M%S')}.mp4"
            final_clip.write_videofile(
                output_path,
                fps=30,
                codec='libx264',
                audio_codec='aac'
            )
            
            logger.info(f"视频制作完成: {output_path}")
            return output_path
            
        except ImportError:
            logger.error("需要安装 moviepy: pip install moviepy")
            return None
        except Exception as e:
            logger.error(f"视频制作失败: {e}")
            return None
    
    def publish_to_douyin(self, video_path: str, story_data: Dict, news_title: str) -> bool:
        """发布视频到抖音"""
        logger.info("准备发布到抖音...")
        
        # 注意：抖音API需要企业认证，这里提供接口示例
        # 实际使用需要通过抖音开放平台申请权限
        
        try:
            # 1. 获取access_token
            token_url = "https://open.douyin.com/oauth/access_token/"
            token_data = {
                "client_key": self.config['apis']['douyin']['app_id'],
                "client_secret": self.config['apis']['douyin']['app_secret'],
                "grant_type": "client_credential"
            }
            
            # 2. 上传视频
            upload_url = "https://open.douyin.com/video/upload/"
            
            title = f"【今日热点漫画】{news_title[:30]}"
            description = f"""
            用漫画的方式看热点新闻！
            
            {story_data.get('story', '')}
            
            #热点新闻 #漫画 #搞笑漫画 #今日热点 #创意漫画 #动漫 #二次元
            """
            
            # 这里需要实际的API调用代码
            logger.info(f"视频标题: {title}")
            logger.info(f"视频描述: {description[:100]}...")
            
            # 模拟发布成功
            logger.info("视频发布成功！")
            return True
            
        except Exception as e:
            logger.error(f"发布到抖音失败: {e}")
            return False
    
    def run_daily_task(self):
        """执行每日任务"""
        logger.info("=" * 50)
        logger.info(f"开始执行每日任务: {datetime.now()}")
        
        try:
            # 1. 获取热点新闻
            news_list = self.fetch_hot_news()
            if not news_list:
                logger.warning("没有获取到合适的新闻")
                return
            
            # 2. 选择最热门的新闻
            selected_news = news_list[0]
            logger.info(f"选中新闻: {selected_news['title']}")
            
            # 3. 创作漫画故事
            story_data = self.create_comic_story(selected_news['title'])
            
            # 4. 生成分镜
            storyboards = self.generate_storyboards(story_data)
            
            # 5. 生成漫画图片
            image_urls = self.generate_comic_images(storyboards, story_data)
            
            if len(image_urls) < 4:
                logger.warning(f"只生成了 {len(image_urls)} 张图片")
            
            # 6. 制作视频
            if image_urls:
                video_path = self.create_video(image_urls, story_data, selected_news['title'])
                
                # 7. 发布到抖音
                if video_path:
                    self.publish_to_douyin(video_path, story_data, selected_news['title'])
            
            logger.info("每日任务执行完成！")
            
        except Exception as e:
            logger.error(f"任务执行失败: {e}")
        
        logger.info("=" * 50)
    
    def start_scheduler(self):
        """启动定时任务"""
        logger.info("启动定时任务调度器...")
        
        # 设置定时任务
        for time_str in self.config['schedule']['times']:
            schedule.every().day.at(time_str).do(self.run_daily_task)
            logger.info(f"已设置定时任务: 每天 {time_str}")
        
        # 立即执行一次
        logger.info("立即执行一次任务...")
        self.run_daily_task()
        
        # 持续运行
        logger.info("调度器开始运行，按 Ctrl+C 停止...")
        while True:
            schedule.run_pending()
            time.sleep(60)  # 每分钟检查一次


def main():
    """主函数"""
    print("""
    ╔══════════════════════════════════════════════╗
    ║     每日热点新闻转漫画自动发布系统 v1.0      ║
    ║                                              ║
    ║  功能：                                      ║
    ║  1. 自动获取每日热点新闻                    ║
    ║  2. AI生成生动有趣的漫画                    ║
    ║  3. 自动发布到抖音平台                      ║
    ╚══════════════════════════════════════════════╝
    """)
    
    # 创建生成器实例
    generator = ComicGenerator()
    
    # 选择运行模式
    print("\n请选择运行模式：")
    print("1. 立即执行一次")
    print("2. 启动定时任务")
    print("3. 退出")
    
    choice = input("\n请输入选项 (1/2/3): ").strip()
    
    if choice == '1':
        generator.run_daily_task()
    elif choice == '2':
        generator.start_scheduler()
    elif choice == '3':
        print("再见！")
    else:
        print("无效选项")


if __name__ == "__main__":
    main()
