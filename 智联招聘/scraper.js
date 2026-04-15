const { chromium } = require('playwright');
const fs = require('fs-extra');
const path = require('path');

class ZhilianJobScraper {
  constructor() {
    this.browser = null;
    this.page = null;
    this.jobData = [];
    this.outputDir = 'job_listings';
  }

  async initialize() {
    // 启动浏览器
    this.browser = await chromium.launch({
      headless: false, // 设为false以便观察过程
      slowMo: 1000 // 减慢操作速度
    });
    this.page = await this.browser.newPage();

    // 设置用户代理和视口
    await this.page.setExtraHTTPHeaders({
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    });
    await this.page.setViewportSize({ width: 1280, height: 720 });

    // 创建输出目录
    await fs.ensureDir(this.outputDir);
  }

  async navigateToJobListings(url) {
    // 先访问登录页面
    console.log('正在访问登录页面: https://landing.zhaopin.com/');
    await this.page.goto('https://landing.zhaopin.com/', { waitUntil: 'networkidle' });

    // 等待页面加载
    await this.page.waitForTimeout(3000);

    console.log('请在浏览器中完成登录，登录完成后按回车继续...');
    await this.waitForUserInput();

    // 登录完成后跳转到目标页面
    console.log('正在跳转到目标页面:', url);
    await this.page.goto(url, { waitUntil: 'networkidle' });

    // 等待目标页面加载完成
    await this.page.waitForTimeout(5000);
  }

  async waitForUserInput() {
    return new Promise((resolve) => {
      process.stdin.resume();
      process.stdin.setEncoding('utf8');
      process.stdin.once('data', () => {
        process.stdin.pause();
        resolve();
      });
    });
  }

  async extractJobListings() {
    let jobCount = 0;
    let hasMoreJobs = true;

    while (hasMoreJobs) {
      // 等待职位列表加载
      await this.page.waitForTimeout(2000);

      // 查找职位卡片的选择器（基于智联招聘校园页面结构）
      const jobSelectors = [
        '.job-card-wrapper a',
        '.job-card a',
        '.position-card a',
        '.job-item a',
        'a[href*="/job/"]',
        'a[href*="/position/"]',
        'a[href*="/zhaopin/"]',
        '.job-box a',
        '.job-list-item a',
        '.position-list-item a',
        '.job-info a',
        '.position-info a'
      ];

      let jobCards = null;
      for (const selector of jobSelectors) {
        try {
          jobCards = await this.page.$$(selector);
          if (jobCards && jobCards.length > 0) {
            console.log(`找到 ${jobCards.length} 个职位，使用选择器: ${selector}`);
            break;
          }
        } catch (e) {
          continue;
        }
      }

      // 如果没有找到职位卡片，尝试通用选择器
      if (!jobCards || jobCards.length === 0) {
        // 尝试查找包含招聘信息的通用元素
        const possibleSelectors = [
          'a[href*="/job/"]',
          'a[href*="/position/"]',
          'a[href*="/zhaopin/"]',
          '.job-title a',
          '.position-title a',
          '.job-name a',
          'h3 a',
          'h4 a',
          '.job-link',
          '.position-link',
          '.job-list-item a',
          '.position-list-item a',
          '.job-info a',
          '.position-info a',
          '.job-item-title a',
          '.position-item-title a'
        ];

        for (const selector of possibleSelectors) {
          try {
            jobCards = await this.page.$$(selector);
            if (jobCards && jobCards.length > 0) {
              console.log(`找到 ${jobCards.length} 个职位链接，使用选择器: ${selector}`);
              break;
            }
          } catch (e) {
            continue;
          }
        }
      }

      if (!jobCards || jobCards.length === 0) {
        console.log('未找到职位卡片，尝试查找页面上的所有职位链接...');

        // 添加更多调试信息
        console.log('当前页面URL:', await this.page.url());

        // 查找页面上所有可能的职位链接
        const allLinks = await this.page.evaluate(() => {
          const links = Array.from(document.querySelectorAll('a'));
          return links.map(link => ({
            href: link.href,
            text: link.textContent.trim(),
            className: link.className,
            id: link.id
          }));
        });

        // 过滤出可能的职位链接
        const jobLinks = allLinks.filter(link =>
          (link.href.includes('/job/') || link.href.includes('/position/') || link.href.includes('/zhaopin/')) &&
          !link.href.includes('#') &&
          link.href.startsWith('http') &&
          link.text.length > 2
        );

        if (jobLinks.length > 0) {
          console.log(`找到 ${jobLinks.length} 个可能的职位链接`);
          // 创建模拟的职位卡片元素
          jobCards = jobLinks.slice(0, 10); // 只处理前10个职位
          console.log('将处理以下职位链接:', jobLinks.slice(0, 5));
        } else {
          console.log('未找到职位信息，尝试分析页面结构...');

          // 分析页面结构，输出所有可能的链接
          console.log('页面上的前30个链接:', JSON.stringify(allLinks.slice(0, 30), null, 2));

          await this.page.screenshot({ path: 'debug-page.png' });
          console.log('已保存调试截图到 debug-page.png');
          break;
        }
      }

      // 点击每个职位并提取信息
      for (let i = 0; i < jobCards.length; i++) {
        try {
          console.log(`正在处理第 ${jobCount + 1} 个职位...`);

          // 等待一下确保页面稳定
          await this.page.waitForTimeout(1000);

          // 检查 jobCards[i] 是 DOM 元素还是链接对象
          if (typeof jobCards[i] === 'object' && jobCards[i].href) {
            // 如果是链接对象，直接跳转到链接
            console.log(`正在跳转到职位链接: ${jobCards[i].href}`);
            await this.page.goto(jobCards[i].href, { waitUntil: 'networkidle' });
          } else {
            // 如果是 DOM 元素，点击它
            await jobCards[i].click();
          }
          console.log(`已点击第 ${i + 1} 个职位`);

          // 等待职位详情页面加载
          await this.page.waitForTimeout(3000);

          // 提取职位信息
          await this.extractAndSaveJobInfo(jobCount);
          jobCount++;

          // 点击浏览器返回按钮
          console.log('点击返回按钮...');
          await this.page.goBack();

          // 等待返回到列表页面
          await this.page.waitForTimeout(2000);
          console.log('已返回职位列表页面');

          // 重新获取职位卡片（因为DOM可能已刷新）
          for (const selector of jobSelectors) {
            try {
              const refreshedJobCards = await this.page.$$(selector);
              if (refreshedJobCards && refreshedJobCards.length > 0) {
                jobCards = refreshedJobCards;
                break;
              }
            } catch (e) {
              continue;
            }
          }

        } catch (error) {
          console.error(`处理第 ${i + 1} 个职位时出错:`, error.message);
          // 如果出错，尝试返回列表页面
          try {
            await this.page.goBack();
            await this.page.waitForTimeout(2000);
          } catch (backError) {
            console.error('返回列表页面失败:', backError.message);
          }
          continue;
        }
      }

      // 检查是否有下一页或更多职位
      hasMoreJobs = await this.checkForMoreJobs();
      if (hasMoreJobs) {
        await this.loadMoreJobs();
      }
    }

    console.log(`总共抓取了 ${jobCount} 个职位`);
  }

  async extractAndSaveJobInfo(index) {
    try {
      console.log('正在提取职位详细信息...');

      // 首先保存截图作为备用
      const screenshotFilename = `job_${String(index + 1).padStart(4, '0')}_screenshot.png`;
      const screenshotPath = path.join(this.outputDir, screenshotFilename);
      await this.page.screenshot({
        path: screenshotPath,
        fullPage: true
      });
      console.log(`已保存截图: ${screenshotFilename}`);

      // 提取职位详细信息
      const jobData = await this.page.evaluate(() => {
        const getTextContent = (selector) => {
          const element = document.querySelector(selector);
          return element ? element.textContent.trim() : '';
        };

        const getAllTextContent = (selector) => {
          const elements = document.querySelectorAll(selector);
          return Array.from(elements).map(el => el.textContent.trim()).filter(text => text);
        };

        // 更准确地提取职位标题
        const extractJobTitle = () => {
          // 尝试多种选择器来获取职位标题
          const titleSelectors = [
            'h1.job-title',
            '.job-title h1',
            'h1',
            '.position-title',
            '.job-name',
            '.job-info h1',
            '.header h1'
          ];

          for (const selector of titleSelectors) {
            const titleElement = document.querySelector(selector);
            if (titleElement && titleElement.textContent.trim()) {
              return titleElement.textContent.trim();
            }
          }

          // 如果还找不到，从页面标题中提取（去除公司名称部分）
          const pageTitle = document.title;
          if (pageTitle && pageTitle.includes('-')) {
            return pageTitle.split('-')[0].trim();
          }

          return '未知职位';
        };

        // 提取公司名称
        const extractCompanyName = () => {
          // 尝试多种选择器来获取公司名称
          const companySelectors = [
            '.company-name a',
            '.company-name',
            '.company-info .name',
            '.job-company .name',
            '.company-title',
            '.job-company-info .company-name',
            '.company-details .name',
            '.employer-name'
          ];

          for (const selector of companySelectors) {
            const companyElement = document.querySelector(selector);
            if (companyElement && companyElement.textContent.trim()) {
              return companyElement.textContent.trim();
            }
          }

          // 从页面文本中查找公司名称
          const text = document.body.innerText;

          // 尝试从页面标题中提取公司名称（如果格式为"职位名称-公司名称-智联招聘"）
          const pageTitle = document.title;
          if (pageTitle && pageTitle.includes('-')) {
            const parts = pageTitle.split('-');
            if (parts.length >= 2 && !parts[1].includes('智联') && !parts[1].includes('招聘')) {
              return parts[1].trim();
            }
          }

          // 查找包含"企业规模"或"公司"关键词的行来定位公司信息
          const lines = text.split('\n');
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            // 如果当前行包含企业规模信息，则公司名可能在前几行
            if (line.includes('企业规模') || line.includes('公司规模')) {
              // 向前查找可能的公司名称
              for (let j = Math.max(0, i-3); j < i; j++) {
                const potentialCompany = lines[j].trim();
                if (potentialCompany.length > 1 && potentialCompany.length < 30 &&
                    !potentialCompany.includes('经验') && !potentialCompany.includes('学历') &&
                    !potentialCompany.includes('薪资') && !potentialCompany.includes('工作地点') &&
                    !potentialCompany.includes('推荐') && !potentialCompany.includes('意向') &&
                    !potentialCompany.includes('岗位') && !potentialCompany.includes('职位')) {
                  return potentialCompany;
                }
              }
            }

            // 查找包含"公司："或"企业："的行
            if (line.match(/(公司|企业)[：:]\s*(.*)/)) {
              const match = line.match(/(公司|企业)[：:]\s*(.*)/);
              if (match[2]) {
                return match[2].trim();
              }
            }
          }

          // 查找可能的公司名称（通常在职位标题之后）
          const title = extractJobTitle();
          const titleIndex = lines.findIndex(line => line.includes(title));
          if (titleIndex >= 0) {
            // 在标题后的几行中查找公司名称
            for (let i = titleIndex + 1; i < Math.min(titleIndex + 6, lines.length); i++) {
              const potentialCompany = lines[i].trim();
              if (potentialCompany.length > 1 && potentialCompany.length < 30 &&
                  !potentialCompany.includes('经验') && !potentialCompany.includes('学历') &&
                  !potentialCompany.includes('薪资') && !potentialCompany.includes('工作地点') &&
                  !potentialCompany.includes('推荐') && !potentialCompany.includes('意向') &&
                  !potentialCompany.includes('岗位') && !potentialCompany.includes('职位') &&
                  !potentialCompany.includes('职责') && !potentialCompany.includes('要求')) {
                return potentialCompany;
              }
            }
          }

          return '未知公司';
        };

        // 提取工作地点
        const extractLocation = () => {
          // 尝试多种选择器来获取工作地点
          const locationSelectors = [
            '.job-address',
            '.job-location',
            '.work-location',
            '.job-info .location',
            '.location',
            '.job-details .location',
            '.position-location'
          ];

          for (const selector of locationSelectors) {
            const locationElement = document.querySelector(selector);
            if (locationElement && locationElement.textContent.trim()) {
              return locationElement.textContent.trim();
            }
          }

          // 从页面文本中查找工作地点
          const text = document.body.innerText;

          // 尝试多种模式匹配工作地点
          const locationPatterns = [
            /工作地点[：:]\s*([^\n]*)/,
            /工作地址[：:]\s*([^\n]*)/,
            /工作城市[：:]\s*([^\n]*)/,
            /地点[：:]\s*([^\n]*)/,
            /([^·\n]*?)·([^·\n]*?)·([^·\n]*?)\s*经验/,
            /地点[：:]\s*(.*)/
          ];

          for (const pattern of locationPatterns) {
            const locationMatch = text.match(pattern);
            if (locationMatch && locationMatch[1]) {
              return locationMatch[1].trim();
            }
          }

          // 查找包含地点信息的行
          const lines = text.split('\n');
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            // 查找包含地点关键词的行
            if (line.includes('地点：') || line.includes('地点:')) {
              const match = line.match(/地点[：:]\s*(.*)/);
              if (match && match[1]) {
                return match[1].trim();
              }
            }

            // 查找包含"·"分隔符的行，通常格式为"地点·经验·学历"
            if (line.includes('·') && line.includes('经验')) {
              const parts = line.split('·');
              if (parts.length > 0) {
                return parts[0].trim();
              }
            }
          }

          return '未知地点';
        };

        // 提取工作经验要求
        const extractExperience = () => {
          const text = document.body.innerText;
          const expMatch = text.match(/经验[^\s·]*/) ||
                          text.match(/经验不限/) ||
                          text.match(/(\d+年)以上/) ||
                          text.match(/(\d+-\d+年)/);

          return expMatch ? expMatch[0] : '经验不限';
        };

        // 提取学历要求
        const extractEducation = () => {
          const text = document.body.innerText;
          const eduMatch = text.match(/(硕士|本科|博士|大专|学历不限)/) ||
                          text.match(/(学士|研究生|博士后)/);

          return eduMatch ? eduMatch[0] : '学历不限';
        };

        // 提取职位类型
        const extractJobType = () => {
          const text = document.body.innerText;
          const typeMatch = text.match(/(全职|兼职|实习)/) ||
                          text.match(/(Full-time|Part-time|Intern)/i);

          return typeMatch ? typeMatch[0] : '全职';
        };

        // 提取公司信息
        const extractCompanyInfo = () => {
          const text = document.body.innerText;
          const infoMatch = text.match(/所属行业[：:]\s*([^\n]*)\s*企业规模[：:]\s*([^\n]*)\s*企业性质[：:]\s*([^\n]*)/) ||
                          text.match(/行业[：:]\s*([^\n]*)\s*规模[：:]\s*([^\n]*)\s*性质[：:]\s*([^\n]*)/);

          return infoMatch ? `行业: ${infoMatch[1]}, 规模: ${infoMatch[2]}, 性质: ${infoMatch[3]}` : '';
        };

        // 提取岗位职责
        const extractJobResponsibilities = () => {
          const text = document.body.innerText;

          // 尝试多种模式匹配岗位职责
          const responsPatterns = [
            /【岗位职责】([\s\S]*?)(【职位要求】|【任职要求】|职位要求|任职要求)/,
            /岗位职责[：:]([\s\S]*?)(【职位要求】|【任职要求】|职位要求|任职要求|工作福利|员工福利)/,
            /工作职责[：:]([\s\S]*?)(【职位要求】|【任职要求】|职位要求|任职要求|工作福利|员工福利)/,
            /职责描述[：:]([\s\S]*?)(【职位要求】|【任职要求】|职位要求|任职要求|工作福利|员工福利)/,
            /主要职责[：:]([\s\S]*?)(【职位要求】|【任职要求】|职位要求|任职要求|工作福利|员工福利)/,
            /Responsibilities[：:]([\s\S]*?)(Requirements|Benefits)/i
          ];

          for (const pattern of responsPatterns) {
            const responsMatch = text.match(pattern);
            if (responsMatch && responsMatch[1]) {
              // 清理提取的内容
              let responsibilities = responsMatch[1].trim();
              // 移除多余的空白行和特殊字符
              responsibilities = responsibilities.replace(/\n\s*\n/g, '\n').trim();
              return responsibilities;
            }
          }

          // 如果正则匹配失败，尝试通过关键词定位
          const lines = text.split('\n');
          let startIndex = -1;
          let endIndex = lines.length;

          // 查找开始位置
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (line.includes('岗位职责') || line.includes('工作职责') ||
                line.includes('职责描述') || line.includes('主要职责')) {
              startIndex = i + 1;
              break;
            }
          }

          // 查找结束位置
          if (startIndex !== -1) {
            for (let i = startIndex; i < lines.length; i++) {
              const line = lines[i].trim();
              if (line.includes('职位要求') || line.includes('任职要求') ||
                  line.includes('工作福利') || line.includes('员工福利') ||
                  line.includes('推荐意向')) {
                endIndex = i;
                break;
              }
            }

            if (endIndex > startIndex) {
              return lines.slice(startIndex, endIndex).join('\n').trim();
            }
          }

          return '';
        };

        // 提取职位要求
        const extractJobRequirements = () => {
          const text = document.body.innerText;

          // 尝试多种模式匹配职位要求
          const reqPatterns = [
            /【职位要求】([\s\S]*?)(【工作在睿驰】|【工作福利】|工作福利|员工福利|推荐意向|$)/,
            /【任职要求】([\s\S]*?)(【工作在睿驰】|【工作福利】|工作福利|员工福利|推荐意向|$)/,
            /职位要求[：:]([\s\S]*?)(【工作在睿驰】|【工作福利】|工作福利|员工福利|推荐意向|$)/,
            /任职要求[：:]([\s\S]*?)(【工作在睿驰】|【工作福利】|工作福利|员工福利|推荐意向|$)/,
            /要求[：:]([\s\S]*?)(【工作在睿驰】|【工作福利】|工作福利|员工福利|推荐意向|$)/,
            /Requirements[：:]([\s\S]*?)(Benefits|推荐意向|$)/i
          ];

          for (const pattern of reqPatterns) {
            const reqMatch = text.match(pattern);
            if (reqMatch && reqMatch[1]) {
              // 清理提取的内容
              let requirements = reqMatch[1].trim();
              // 移除多余的空白行和特殊字符
              requirements = requirements.replace(/\n\s*\n/g, '\n').trim();
              return requirements;
            }
          }

          // 如果正则匹配失败，尝试通过关键词定位
          const lines = text.split('\n');
          let startIndex = -1;
          let endIndex = lines.length;

          // 查找开始位置
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (line.includes('职位要求') || line.includes('任职要求') || line.includes('要求')) {
              startIndex = i + 1;
              break;
            }
          }

          // 查找结束位置
          if (startIndex !== -1) {
            for (let i = startIndex; i < lines.length; i++) {
              const line = lines[i].trim();
              if (line.includes('工作福利') || line.includes('员工福利') ||
                  line.includes('工作在睿驰') || line.includes('推荐意向')) {
                endIndex = i;
                break;
              }
            }

            if (endIndex > startIndex) {
              return lines.slice(startIndex, endIndex).join('\n').trim();
            }
          }

          return '';
        };

        // 提取工作环境/福利
        const extractWorkEnvironment = () => {
          const text = document.body.innerText;

          // 尝试多种模式匹配工作环境
          const envPatterns = [
            /【工作在睿驰】([\s\S]*?)(推荐意向|$)/,
            /【工作福利】([\s\S]*?)(推荐意向|$)/,
            /【员工福利】([\s\S]*?)(推荐意向|$)/,
            /福利待遇[：:]([\s\S]*?)(推荐意向|$)/,
            /工作福利[：:]([\s\S]*?)(推荐意向|$)/,
            /员工福利[：:]([\s\S]*?)(推荐意向|$)/,
            /Benefits[：:]([\s\S]*?)(推荐意向|$)/i
          ];

          for (const pattern of envPatterns) {
            const envMatch = text.match(pattern);
            if (envMatch && envMatch[1]) {
              // 清理提取的内容
              let environment = envMatch[1].trim();
              // 移除多余的空白行和特殊字符
              environment = environment.replace(/\n\s*\n/g, '\n').trim();
              return environment;
            }
          }

          // 如果正则匹配失败，尝试通过关键词定位
          const lines = text.split('\n');
          let startIndex = -1;
          let endIndex = lines.length;

          // 查找开始位置
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (line.includes('工作在睿驰') || line.includes('工作福利') ||
                line.includes('员工福利') || line.includes('福利待遇')) {
              startIndex = i + 1;
              break;
            }
          }

          // 查找结束位置
          if (startIndex !== -1) {
            for (let i = startIndex; i < lines.length; i++) {
              const line = lines[i].trim();
              if (line.includes('推荐意向') || line.includes('申请职位')) {
                endIndex = i;
                break;
              }
            }

            if (endIndex > startIndex) {
              return lines.slice(startIndex, endIndex).join('\n').trim();
            }
          }

          return '';
        };

        // 使用改进的提取函数来获取结构化信息
        return {
          title: extractJobTitle(),
          company: extractCompanyName(),
          location: extractLocation(),
          experience: extractExperience(),
          education: extractEducation(),
          jobType: extractJobType(),
          companyInfo: extractCompanyInfo(),
          jobResponsibilities: extractJobResponsibilities(),
          jobRequirements: extractJobRequirements(),
          workEnvironment: extractWorkEnvironment(),

          url: window.location.href,
          scrapedAt: new Date().toISOString(),

          // 完整页面内容作为备用
          fullPageContent: document.body.innerText
        };
      });

      // 添加抓取信息和截图路径
      jobData.scrapedAt = new Date().toISOString();
      jobData.index = index + 1;
      jobData.screenshotPath = screenshotFilename;

      // 保存职位数据
      await this.saveJobData(jobData, index);

      console.log(`已保存职位: ${jobData.title} - ${jobData.company}`);
      console.log(`截图已保存为: ${screenshotFilename}`);
      return jobData;

    } catch (error) {
      console.error('提取职位信息时出错:', error);
      return null;
    }
  }

  async saveJobData(jobData, index) {
    // 保存为单独的JSON文件
    const filename = `job_${String(index + 1).padStart(4, '0')}.json`;
    const filepath = path.join(this.outputDir, filename);
    await fs.writeJson(filepath, jobData, { spaces: 2 });

    // 同时保存为可读的文本文件
    const textFilename = `job_${String(index + 1).padStart(4, '0')}.txt`;
    const textFilepath = path.join(this.outputDir, textFilename);

    const textContent = `
==================================================
职位信息 #${index + 1}
==================================================

职位标题: ${jobData.title}
公司名称: ${jobData.company}
工作地点: ${jobData.location}
工作经验: ${jobData.experience}
学历要求: ${jobData.education}
职位类型: ${jobData.jobType}
公司信息: ${jobData.companyInfo}
职位链接: ${jobData.url}
截图文件: ${jobData.screenshotPath}
抓取时间: ${jobData.scrapedAt}

--------------------------------------------------
岗位职责:
--------------------------------------------------
${jobData.jobResponsibilities || '暂无岗位职责信息'}

--------------------------------------------------
职位要求:
--------------------------------------------------
${jobData.jobRequirements || '暂无职位要求信息'}

--------------------------------------------------
工作环境/福利:
--------------------------------------------------
${jobData.workEnvironment || '暂无工作环境信息'}

==================================================
完整页面内容 (备用):
==================================================
${jobData.fullPageContent}
`;

    await fs.writeFile(textFilepath, textContent, 'utf8');

    // 同时添加到总数据数组
    this.jobData.push(jobData);

    // 保存所有数据到一个文件
    const allDataPath = path.join(this.outputDir, 'all_jobs.json');
    await fs.writeJson(allDataPath, this.jobData, { spaces: 2 });

    // 保存所有数据为一个大的文本文件
    const allTextPath = path.join(this.outputDir, 'all_jobs.txt');
    const allTextContent = this.jobData.map((job, i) => `
==================================================
职位信息 #${i + 1}
==================================================

职位标题: ${job.title}
公司名称: ${job.company}
工作地点: ${job.location}
工作经验: ${job.experience}
学历要求: ${job.education}
职位类型: ${job.jobType}
公司信息: ${job.companyInfo}
职位链接: ${job.url}
抓取时间: ${job.scrapedAt}

--------------------------------------------------
岗位职责:
--------------------------------------------------
${job.jobResponsibilities || '暂无岗位职责信息'}

--------------------------------------------------
职位要求:
--------------------------------------------------
${job.jobRequirements || '暂无职位要求信息'}

--------------------------------------------------
工作环境/福利:
--------------------------------------------------
${job.workEnvironment || '暂无工作环境信息'}

`).join('\n\n');

    await fs.writeFile(allTextPath, allTextContent, 'utf8');
  }

  async checkForMoreJobs() {
    // 检查是否有下一页按钮或加载更多按钮
    const moreSelectors = [
      '.next-page',
      '.load-more',
      '.pagination .next',
      '[data-testid="next-page"]',
      'button:contains("下一页")',
      'button:contains("加载更多")'
    ];

    for (const selector of moreSelectors) {
      try {
        const element = await this.page.$(selector);
        if (element) {
          const isEnabled = await element.isEnabled();
          const isVisible = await element.isVisible();
          if (isEnabled && isVisible) {
            return true;
          }
        }
      } catch (e) {
        continue;
      }
    }

    return false;
  }

  async loadMoreJobs() {
    // 尝试点击下一页或加载更多
    const moreSelectors = [
      '.next-page',
      '.load-more',
      '.pagination .next',
      '[data-testid="next-page"]'
    ];

    for (const selector of moreSelectors) {
      try {
        const element = await this.page.$(selector);
        if (element) {
          await element.click();
          await this.page.waitForTimeout(3000);
          return;
        }
      } catch (e) {
        continue;
      }
    }

    // 如果没有找到按钮，尝试滚动到底部触发加载
    await this.page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
    });
    await this.page.waitForTimeout(3000);
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
    }
    console.log(`\n抓取完成！数据已保存到 ${this.outputDir} 目录`);
    console.log(`总共保存了 ${this.jobData.length} 个职位信息`);
  }
}

// 使用脚本
async function main() {
  const scraper = new ZhilianJobScraper();

  try {
    await scraper.initialize();

    const targetUrl = 'https://xiaoyuan.zhaopin.com/search/index?refcode=4404&cateType=major&major=10384&city=599';
    await scraper.navigateToJobListings(targetUrl);
    await scraper.extractJobListings();

  } catch (error) {
    console.error('抓取过程中出现错误:', error);
  } finally {
    await scraper.close();
  }
}

// 如果直接运行此文件则执行main函数
if (require.main === module) {
  main().catch(console.error);
}

module.exports = ZhilianJobScraper;