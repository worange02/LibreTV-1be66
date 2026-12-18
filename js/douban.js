// 豆瓣热门电影电视剧推荐功能（已改为 TMDB API）

// ==================== TMDB API 配置 ====================
const TMDB_API_KEY = '7ce3424dc3a8381a63e4a311ce14a2c7';
const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w300';

// ==================== 代理配置（关键修复） ====================
// api.themoviedb.org / image.tmdb.org 在国内直连不通，会导致
// “❌ 获取数据失败，请稍后重试  错误: Failed to fetch”。
// 这里把 TMDB 的接口和图片都改为经过本站自己的 /proxy/ 转发。
const _PROXY_BASE = (typeof PROXY_URL !== 'undefined' && PROXY_URL) ? PROXY_URL : '/proxy/';

function _proxyAuthHash() {
    try {
        return (window.__ENV__ && window.__ENV__.PASSWORD)
            || localStorage.getItem('proxyAuthHash')
            || localStorage.getItem('passwordHash')
            || localStorage.getItem('userPassword')
            || '';
    } catch (e) {
        return '';
    }
}

function viaProxy(targetUrl) {
    const hash = _proxyAuthHash();
    return `${_PROXY_BASE}${encodeURIComponent(targetUrl)}` + (hash ? `?auth=${encodeURIComponent(hash)}` : '');
}

function tmdbImage(posterPath, width) {
    if (!posterPath) return 'image/logo.png';
    const src = /^https?:\/\//.test(posterPath) ? posterPath : `${TMDB_IMAGE_BASE}${posterPath}`;
    return `/.netlify/images?url=${encodeURIComponent(src)}&w=${width || 300}`;
}

// 图片 CDN 失败时的兜底：走本站 /proxy/ 转发原图
function tmdbImageFallback(posterPath) {
    if (!posterPath) return '';
    if (/^https?:\/\//.test(posterPath)) return viaProxy(posterPath);
    return viaProxy(`${TMDB_IMAGE_BASE}${posterPath}`);
}

// TMDB 分类映射
const TMDB_MOVIE_CATEGORIES = {
    '热门': 'popular',
    '最新': 'now_playing',
    '经典': 'top_rated',
    '豆瓣高分': 'top_rated',
    '动作': 28,
    '喜剧': 35,
    '爱情': 10749,
    '科幻': 878,
    '悬疑': 9648,
    '恐怖': 27,
    '动画': 16,
    '纪录片': 99,
    '冷门佳片': 'top_rated',
    '华语': undefined,
    '欧美': undefined,
    '韩国': undefined,
    '日本': undefined,
    '日综': undefined,
    '治愈': undefined
};

const TMDB_TV_CATEGORIES = {
    '热门': 'popular',
    '美剧': 10759,
    '英剧': undefined,
    '韩剧': undefined,
    '日剧': undefined,
    '国产剧': undefined,
    '港剧': undefined,
    '日本动画': 16,
    '综艺': 10764,
    '纪录片': 99
};

// ==================== 标签管理 ====================
let defaultMovieTags = ['热门', '最新', '经典', '豆瓣高分', '冷门佳片', '华语', '欧美', '韩国', '日本', '动作', '喜剧', '日综', '爱情', '科幻', '悬疑', '恐怖', '治愈'];
let defaultTvTags = ['热门', '美剧', '英剧', '韩剧', '日剧', '国产剧', '港剧', '日本动画', '综艺', '纪录片'];

let movieTags = [];
let tvTags = [];
let doubanMovieTvCurrentSwitch = 'movie';
let doubanCurrentTag = '热门';
let doubanPageStart = 0;
const doubanPageSize = 16;

function loadUserTags() {
    try {
        const savedMovieTags = localStorage.getItem('userMovieTags');
        const savedTvTags = localStorage.getItem('userTvTags');
        movieTags = savedMovieTags ? JSON.parse(savedMovieTags) : [...defaultMovieTags];
        tvTags = savedTvTags ? JSON.parse(savedTvTags) : [...defaultTvTags];
    } catch (e) {
        console.error('加载标签失败：', e);
        movieTags = [...defaultMovieTags];
        tvTags = [...defaultTvTags];
    }
}

function saveUserTags() {
    try {
        localStorage.setItem('userMovieTags', JSON.stringify(movieTags));
        localStorage.setItem('userTvTags', JSON.stringify(tvTags));
    } catch (e) {
        console.error('保存标签失败：', e);
        showToast('保存标签失败', 'error');
    }
}

// ==================== 初始化 ====================
function initDouban() {
    const doubanToggle = document.getElementById('doubanToggle');
    if (doubanToggle) {
        const isEnabled = localStorage.getItem('doubanEnabled') === 'true';
        doubanToggle.checked = isEnabled;
        
        const toggleBg = doubanToggle.nextElementSibling;
        const toggleDot = toggleBg.nextElementSibling;
        if (isEnabled) {
            toggleBg.classList.add('bg-pink-600');
            toggleDot.classList.add('translate-x-6');
        }
        
        doubanToggle.addEventListener('change', function(e) {
            const isChecked = e.target.checked;
            localStorage.setItem('doubanEnabled', isChecked);
            
            if (isChecked) {
                toggleBg.classList.add('bg-pink-600');
                toggleDot.classList.add('translate-x-6');
            } else {
                toggleBg.classList.remove('bg-pink-600');
                toggleDot.classList.remove('translate-x-6');
            }
            
            updateDoubanVisibility();
        });
        
        updateDoubanVisibility();
        window.scrollTo(0, 0);
    }

    loadUserTags();
    renderDoubanMovieTvSwitch();
    renderDoubanTags();
    setupDoubanRefreshBtn();
    
    if (localStorage.getItem('doubanEnabled') === 'true') {
        renderRecommend(doubanCurrentTag, doubanPageSize, doubanPageStart);
    }
}

function updateDoubanVisibility() {
    const doubanArea = document.getElementById('doubanArea');
    if (!doubanArea) return;
    
    const isEnabled = localStorage.getItem('doubanEnabled') === 'true';
    const isSearching = document.getElementById('resultsArea') && 
        !document.getElementById('resultsArea').classList.contains('hidden');
    
    if (isEnabled && !isSearching) {
        doubanArea.classList.remove('hidden');
        if (document.getElementById('douban-results').children.length === 0) {
            renderRecommend(doubanCurrentTag, doubanPageSize, doubanPageStart);
        }
    } else {
        doubanArea.classList.add('hidden');
    }
}

// ==================== 搜索相关 ====================
function fillSearchInput(title) {
    if (!title) return;
    const safeTitle = title.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const input = document.getElementById('searchInput');
    if (input) {
        input.value = safeTitle;
        input.focus();
        showToast('已填充搜索内容，点击搜索按钮开始搜索', 'info');
    }
}

function fillAndSearch(title) {
    if (!title) return;
    const safeTitle = title.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const input = document.getElementById('searchInput');
    if (input) {
        input.value = safeTitle;
        search();
        try {
            const encodedQuery = encodeURIComponent(safeTitle);
            window.history.pushState(
                { search: safeTitle }, 
                `搜索: ${safeTitle} - LibreTV`, 
                `/s=${encodedQuery}`
            );
            document.title = `搜索: ${safeTitle} - LibreTV`;
        } catch (e) {
            console.error('更新浏览器历史失败:', e);
        }
    }
}

async function fillAndSearchWithDouban(title) {
    if (!title) return;
    const safeTitle = title.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    
    if (typeof selectedAPIs !== 'undefined' && !selectedAPIs.includes('dbzy')) {
        const doubanCheckbox = document.querySelector('input[id="api_dbzy"]');
        if (doubanCheckbox) {
            doubanCheckbox.checked = true;
            if (typeof updateSelectedAPIs === 'function') {
                updateSelectedAPIs();
            } else {
                selectedAPIs.push('dbzy');
                localStorage.setItem('selectedAPIs', JSON.stringify(selectedAPIs));
                const countEl = document.getElementById('selectedAPICount');
                if (countEl) countEl.textContent = selectedAPIs.length;
            }
            showToast('已自动选择豆瓣资源API', 'info');
        }
    }
    
    const input = document.getElementById('searchInput');
    if (input) {
        input.value = safeTitle;
        await search();
        try {
            const encodedQuery = encodeURIComponent(safeTitle);
            window.history.pushState(
                { search: safeTitle }, 
                `搜索: ${safeTitle} - LibreTV`, 
                `/s=${encodedQuery}`
            );
            document.title = `搜索: ${safeTitle} - LibreTV`;
        } catch (e) {
            console.error('更新浏览器历史失败:', e);
        }
        if (window.innerWidth <= 768) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }
}

// ==================== UI 渲染 ====================
function renderDoubanMovieTvSwitch() {
    const movieToggle = document.getElementById('douban-movie-toggle');
    const tvToggle = document.getElementById('douban-tv-toggle');
    if (!movieToggle || !tvToggle) return;

    movieToggle.addEventListener('click', function() {
        if (doubanMovieTvCurrentSwitch !== 'movie') {
            movieToggle.classList.add('bg-pink-600', 'text-white');
            movieToggle.classList.remove('text-gray-300');
            tvToggle.classList.remove('bg-pink-600', 'text-white');
            tvToggle.classList.add('text-gray-300');
            doubanMovieTvCurrentSwitch = 'movie';
            doubanCurrentTag = '热门';
            renderDoubanTags(movieTags);
            setupDoubanRefreshBtn();
            if (localStorage.getItem('doubanEnabled') === 'true') {
                renderRecommend(doubanCurrentTag, doubanPageSize, doubanPageStart);
            }
        }
    });
    
    tvToggle.addEventListener('click', function() {
        if (doubanMovieTvCurrentSwitch !== 'tv') {
            tvToggle.classList.add('bg-pink-600', 'text-white');
            tvToggle.classList.remove('text-gray-300');
            movieToggle.classList.remove('bg-pink-600', 'text-white');
            movieToggle.classList.add('text-gray-300');
            doubanMovieTvCurrentSwitch = 'tv';
            doubanCurrentTag = '热门';
            renderDoubanTags(tvTags);
            setupDoubanRefreshBtn();
            if (localStorage.getItem('doubanEnabled') === 'true') {
                renderRecommend(doubanCurrentTag, doubanPageSize, doubanPageStart);
            }
        }
    });
}

function renderDoubanTags(tags) {
    const tagContainer = document.getElementById('douban-tags');
    if (!tagContainer) return;
    
    const currentTags = doubanMovieTvCurrentSwitch === 'movie' ? movieTags : tvTags;
    tagContainer.innerHTML = '';

    const manageBtn = document.createElement('button');
    manageBtn.className = 'py-1.5 px-3.5 rounded text-sm font-medium transition-all duration-300 bg-[#1a1a1a] text-gray-300 hover:bg-pink-700 hover:text-white border border-[#333] hover:border-white';
    manageBtn.innerHTML = '<span class="flex items-center"><svg class="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"></path></svg>管理标签</span>';
    manageBtn.onclick = function() { showTagManageModal(); };
    tagContainer.appendChild(manageBtn);

    currentTags.forEach(tag => {
        const btn = document.createElement('button');
        let btnClass = 'py-1.5 px-3.5 rounded text-sm font-medium transition-all duration-300 border ';
        if (tag === doubanCurrentTag) {
            btnClass += 'bg-pink-600 text-white shadow-md border-white';
        } else {
            btnClass += 'bg-[#1a1a1a] text-gray-300 hover:bg-pink-700 hover:text-white border-[#333] hover:border-white';
        }
        btn.className = btnClass;
        btn.textContent = tag;
        btn.onclick = function() {
            if (doubanCurrentTag !== tag) {
                doubanCurrentTag = tag;
                doubanPageStart = 0;
                renderRecommend(doubanCurrentTag, doubanPageSize, doubanPageStart);
                renderDoubanTags();
            }
        };
        tagContainer.appendChild(btn);
    });
}

function setupDoubanRefreshBtn() {
    const btn = document.getElementById('douban-refresh');
    if (!btn) return;
    
    btn.onclick = function() {
        doubanPageStart += doubanPageSize;
        if (doubanPageStart > 9 * doubanPageSize) {
            doubanPageStart = 0;
        }
        renderRecommend(doubanCurrentTag, doubanPageSize, doubanPageStart);
    };
}

// ==================== TMDB API 核心 ====================
async function fetchTMDBData(type, category, page = 1) {
    const isMovie = type === 'movie';
    const categories = isMovie ? TMDB_MOVIE_CATEGORIES : TMDB_TV_CATEGORIES;
    const categoryValue = categories[category];
    
    let url;
    
    // 如果是数字，用 discover API 按 genre 筛选
    if (typeof categoryValue === 'number') {
        url = `${TMDB_BASE_URL}/discover/${type}?api_key=${TMDB_API_KEY}&language=zh-CN&page=${page}&with_genres=${categoryValue}&sort_by=popularity.desc`;
    } else if (['popular', 'now_playing', 'top_rated'].includes(categoryValue)) {
        url = `${TMDB_BASE_URL}/${type}/${categoryValue}?api_key=${TMDB_API_KEY}&language=zh-CN&page=${page}`;
    } else {
        // 未映射的分类，默认用 popular
        url = `${TMDB_BASE_URL}/${type}/popular?api_key=${TMDB_API_KEY}&language=zh-CN&page=${page}`;
    }
    
    // 先走本站代理（国内可用）；若代理不可用再尝试直连
    let response = null;
    try {
        response = await fetch(viaProxy(url));
    } catch (e) {
        response = null;
    }
    if (!response || !response.ok) {
        try {
            response = await fetch(url);
        } catch (e) {
            response = null;
        }
    }
    if (!response || !response.ok) {
        throw new Error(`TMDB API error: ${response ? response.status : 'network'}`);
    }
    
    const data = await response.json();
    
    return {
        subjects: data.results.map(item => ({
            title: isMovie ? (item.title || item.name) : (item.name || item.title),
            cover: tmdbImage(item.poster_path),
            coverFallback: tmdbImageFallback(item.poster_path),
            rate: item.vote_average ? item.vote_average.toFixed(1) : '暂无',
            url: `https://www.themoviedb.org/${type}/${item.id}`
        }))
    };
}

// 兼容旧接口
async function fetchDoubanData(url) {
    const urlObj = new URL(url);
    const type = urlObj.searchParams.get('type') || 'movie';
    const tag = decodeURIComponent(urlObj.searchParams.get('tag') || '热门');
    const pageStart = parseInt(urlObj.searchParams.get('page_start') || '0', 10);
    const page = Math.floor(pageStart / 16) + 1;
    return await fetchTMDBData(type, tag, page);
}

// ==================== 渲染推荐 ====================
function renderRecommend(tag, pageLimit, pageStart) {
    const container = document.getElementById("douban-results");
    if (!container) return;

    const loadingOverlayHTML = `
        <div class="absolute inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-10">
            <div class="flex items-center justify-center">
                <div class="w-6 h-6 border-2 border-pink-500 border-t-transparent rounded-full animate-spin inline-block"></div>
                <span class="text-pink-500 ml-4">加载中...</span>
            </div>
        </div>
    `;

    container.classList.add("relative");
    container.insertAdjacentHTML('beforeend', loadingOverlayHTML);
    
    const target = `https://movie.douban.com/j/search_subjects?type=${doubanMovieTvCurrentSwitch}&tag=${tag}&sort=recommend&page_limit=${pageLimit}&page_start=${pageStart}`;
    
    fetchDoubanData(target)
        .then(data => {
            renderDoubanCards(data, container);
        })
        .catch(error => {
            console.error("获取数据失败：", error);
            container.innerHTML = `
                <div class="col-span-full text-center py-8">
                    <div class="text-red-400">❌ 获取数据失败，请稍后重试</div>
                    <div class="text-gray-500 text-sm mt-2">错误: ${error.message}</div>
                </div>
            `;
        });
}

function renderDoubanCards(data, container) {
    const fragment = document.createDocumentFragment();
    
    if (!data.subjects || data.subjects.length === 0) {
        const emptyEl = document.createElement("div");
        emptyEl.className = "col-span-full text-center py-8";
        emptyEl.innerHTML = `<div class="text-pink-500">❌ 暂无数据，请尝试其他分类或刷新</div>`;
        fragment.appendChild(emptyEl);
    } else {
        data.subjects.forEach(item => {
            const card = document.createElement("div");
            card.className = "bg-[#111] hover:bg-[#222] transition-all duration-300 rounded-lg overflow-hidden flex flex-col transform hover:scale-105 shadow-md hover:shadow-lg";
            
            const safeTitle = item.title
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
            
            const safeRate = (item.rate || "暂无")
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
            
            // 封面优先走 Netlify 图片 CDN，失败再经本站 /proxy/ 转发，最后回退站标
            const coverUrl = item.cover;
            const coverFallback = (item.coverFallback || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
            
            card.innerHTML = `
                <div class="relative w-full aspect-[2/3] overflow-hidden cursor-pointer" onclick="fillAndSearchWithDouban('${safeTitle}')">
                    <img src="${coverUrl}" data-fb="${coverFallback}" alt="${safeTitle}" 
                        class="w-full h-full object-cover transition-transform duration-500 hover:scale-110"
                        onerror="var f=this.getAttribute('data-fb'); if(f){this.setAttribute('data-fb',''); this.src=f;} else {this.onerror=null; this.src='image/logo.png'; this.classList.add('object-contain');}"
                        loading="lazy" referrerpolicy="no-referrer">
                    <div class="absolute inset-0 bg-gradient-to-t from-black to-transparent opacity-60"></div>
                    <div class="absolute bottom-2 left-2 bg-black/70 text-white text-xs px-2 py-1 rounded-sm">
                        <span class="text-yellow-400">★</span> ${safeRate}
                    </div>
                    <div class="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-2 py-1 rounded-sm hover:bg-[#333] transition-colors">
                        <a href="${item.url}" target="_blank" rel="noopener noreferrer" title="在TMDB查看" onclick="event.stopPropagation();">
                            🔗
                        </a>
                    </div>
                </div>
                <div class="p-2 text-center bg-[#111]">
                    <button onclick="fillAndSearchWithDouban('${safeTitle}')" 
                            class="text-sm font-medium text-white truncate w-full hover:text-pink-400 transition"
                            title="${safeTitle}">
                        ${safeTitle}
                    </button>
                </div>
            `;
            
            fragment.appendChild(card);
        });
    }
    
    container.innerHTML = "";
    container.appendChild(fragment);
}

function resetToHome() {
    resetSearchArea();
    updateDoubanVisibility();
}

document.addEventListener('DOMContentLoaded', initDouban);

// ==================== 标签管理 ====================
function showTagManageModal() {
    let modal = document.getElementById('tagManageModal');
    if (modal) {
        document.body.removeChild(modal);
    }
    
    modal = document.createElement('div');
    modal.id = 'tagManageModal';
    modal.className = 'fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-40';
    
    const isMovie = doubanMovieTvCurrentSwitch === 'movie';
    const currentTags = isMovie ? movieTags : tvTags;
    const defaultTags = isMovie ? defaultMovieTags : defaultTvTags;
    
    modal.innerHTML = `
        <div class="bg-[#191919] rounded-lg p-6 max-w-md w-full max-h-[90vh] overflow-y-auto relative">
            <button id="closeTagModal" class="absolute top-4 right-4 text-gray-400 hover:text-white text-xl">&times;</button>
            <h3 class="text-xl font-bold text-white mb-4">标签管理 (${isMovie ? '电影' : '电视剧'})</h3>
            <div class="mb-4">
                <div class="flex justify-between items-center mb-2">
                    <h4 class="text-lg font-medium text-gray-300">标签列表</h4>
                    <button id="resetTagsBtn" class="text-xs px-2 py-1 bg-gray-700 hover:bg-gray-600 text-white rounded">恢复默认标签</button>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4" id="tagsGrid">
                    ${currentTags.length ? currentTags.map(tag => {
                        const canDelete = tag !== '热门';
                        return `
                            <div class="bg-[#1a1a1a] text-gray-300 py-1.5 px-3 rounded text-sm font-medium flex justify-between items-center group">
                                <span>${tag}</span>
                                ${canDelete ? 
                                    `<button class="delete-tag-btn text-gray-500 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity" data-tag="${tag}">✕</button>` : 
                                    `<span class="text-gray-500 text-xs italic opacity-0 group-hover:opacity-100">必需</span>`
                                }
                            </div>
                        `;
                    }).join('') : 
                    `<div class="col-span-full text-center py-4 text-gray-500">无标签，请添加或恢复默认</div>`}
                </div>
            </div>
            <div class="border-t border-gray-700 pt-4">
                <h4 class="text-lg font-medium text-gray-300 mb-3">添加新标签</h4>
                <form id="addTagForm" class="flex items-center">
                    <input type="text" id="newTagInput" placeholder="输入标签名称..." 
                           class="flex-1 bg-[#222] text-white border border-gray-700 rounded px-3 py-2 focus:outline-none focus:border-pink-500">
                    <button type="submit" class="ml-2 bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded">添加</button>
                </form>
                <p class="text-xs text-gray-500 mt-2">提示：标签名称不能为空，不能重复，不能包含特殊字符</p>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
    
    setTimeout(() => {
        document.getElementById('newTagInput').focus();
    }, 100);
    
    document.getElementById('closeTagModal').addEventListener('click', function() {
        document.body.removeChild(modal);
    });
    
    modal.addEventListener('click', function(e) {
        if (e.target === modal) {
            document.body.removeChild(modal);
        }
    });
    
    document.getElementById('resetTagsBtn').addEventListener('click', function() {
        resetTagsToDefault();
        showTagManageModal();
    });
    
    document.querySelectorAll('.delete-tag-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            const tagToDelete = this.getAttribute('data-tag');
            deleteTag(tagToDelete);
            showTagManageModal();
        });
    });
    
    document.getElementById('addTagForm').addEventListener('submit', function(e) {
        e.preventDefault();
        const input = document.getElementById('newTagInput');
        const newTag = input.value.trim();
        if (newTag) {
            addTag(newTag);
            input.value = '';
            showTagManageModal();
        }
    });
}

function addTag(tag) {
    const safeTag = tag.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const isMovie = doubanMovieTvCurrentSwitch === 'movie';
    const currentTags = isMovie ? movieTags : tvTags;
    
    const exists = currentTags.some(
        existingTag => existingTag.toLowerCase() === safeTag.toLowerCase()
    );
    
    if (exists) {
        showToast('标签已存在', 'warning');
        return;
    }
    
    if (isMovie) {
        movieTags.push(safeTag);
    } else {
        tvTags.push(safeTag);
    }
    
    saveUserTags();
    renderDoubanTags();
    showToast('标签添加成功', 'success');
}

function deleteTag(tag) {
    if (tag === '热门') {
        showToast('热门标签不能删除', 'warning');
        return;
    }
    
    const isMovie = doubanMovieTvCurrentSwitch === 'movie';
    const currentTags = isMovie ? movieTags : tvTags;
    const index = currentTags.indexOf(tag);
    
    if (index !== -1) {
        currentTags.splice(index, 1);
        saveUserTags();
        
        if (doubanCurrentTag === tag) {
            doubanCurrentTag = '热门';
            doubanPageStart = 0;
            renderRecommend(doubanCurrentTag, doubanPageSize, doubanPageStart);
        }
        
        renderDoubanTags();
        showToast('标签删除成功', 'success');
    }
}

function resetTagsToDefault() {
    const isMovie = doubanMovieTvCurrentSwitch === 'movie';
    
    if (isMovie) {
        movieTags = [...defaultMovieTags];
    } else {
        tvTags = [...defaultTvTags];
    }
    
    doubanCurrentTag = '热门';
    doubanPageStart = 0;
    saveUserTags();
    renderDoubanTags();
    renderRecommend(doubanCurrentTag, doubanPageSize, doubanPageStart);
    showToast('已恢复默认标签', 'success');
}
