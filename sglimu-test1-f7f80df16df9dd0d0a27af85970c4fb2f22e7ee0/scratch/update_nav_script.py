import re

script_path = r"sglimu-test1-f7f80df16df9dd0d0a27af85970c4fb2f22e7ee0\script.js"

with open(script_path, "r", encoding="utf-8") as f:
    content = f.read()

# Target block in initDynamicNav
target_old = """                    let middlesHtml = '';
                    for (const midKey of sortedMiddles) {
                        const middle = middles[midKey];
                        
                        // 기존 페이지 매핑 로직 (ID 기반)
                        // [수정] 카테고리 링크 결정 로직 고도화
                        let link = '#';
                        const lowerKey = midKey.toLowerCase();
                        
                        if (lowerKey === 'rfid') link = 'rfid.html';
                        else if (lowerKey === 'em') link = 'em.html';
                        else if (lowerKey.includes('arrange')) link = 'supplies-arrange.html';
                        else if (lowerKey.includes('protect')) link = 'supplies-protect.html';
                        else if (lowerKey.includes('lend')) link = 'supplies-lend.html';
                        else if (lowerKey === 'sterilizer' || lowerKey.includes('etc')) link = 'sterilizer.html';
                        else if (lowerKey === 'koas') link = 'furniture-koas.html';
                        else if (lowerKey === 'fomus') link = 'furniture-fomus.html';
                        else if (lowerKey === 'fursys') link = 'furniture-fursys.html';
                        else if (lowerKey === 'custom') link = 'furniture-custom.html';
                        else if (lowerKey === 'sign' || lowerKey.includes('class')) link = 'sign-class.html';
                        else if (lowerKey.includes('board')) link = 'sign-board.html';
                        else if (lowerKey.includes('date')) link = 'sign-date.html';
                        else if (lowerKey.includes('custom_sign')) link = 'sign-custom.html';
                        else {
                            // 등록되지 않은 새로운 카테고리인 경우 동적 페이지로 연결
                            link = `category.html?id=${midKey}`; 
                        }
                        
                        middlesHtml += `<li><a href="${link}">${middle.label}</a></li>`;
                    }

                    li.innerHTML = `
                        <a href="javascript:void(0);">${major.label}</a>
                        <ul class="submenu">
                            ${middlesHtml}
                        </ul>
                    `;"""

replacement_new = """                    let middlesHtml = '';
                    for (const midKey of sortedMiddles) {
                        const middle = middles[midKey];
                        
                        // 기존 페이지 매핑 로직 (ID 기반)
                        let link = '#';
                        const lowerKey = midKey.toLowerCase();
                        
                        if (lowerKey === 'rfid') link = 'rfid.html';
                        else if (lowerKey === 'em') link = 'em.html';
                        else if (lowerKey.includes('arrange')) link = 'supplies-arrange.html';
                        else if (lowerKey.includes('protect')) link = 'supplies-protect.html';
                        else if (lowerKey.includes('lend')) link = 'supplies-lend.html';
                        else if (lowerKey === 'sterilizer' || lowerKey.includes('etc')) link = 'sterilizer.html';
                        else if (lowerKey === 'koas') link = 'furniture-koas.html';
                        else if (lowerKey === 'fomus') link = 'furniture-fomus.html';
                        else if (lowerKey === 'fursys') link = 'furniture-fursys.html';
                        else if (lowerKey === 'custom') link = 'furniture-custom.html';
                        else if (lowerKey === 'sign' || lowerKey.includes('class')) link = 'sign-class.html';
                        else if (lowerKey.includes('board')) link = 'sign-board.html';
                        else if (lowerKey.includes('date')) link = 'sign-date.html';
                        else if (lowerKey.includes('custom_sign')) link = 'sign-custom.html';
                        else {
                            // 등록되지 않은 새로운 카테고리인 경우 동적 페이지로 연결
                            link = `category.html?id=${midKey}`; 
                        }
                        
                        // [메가 메뉴] 소분류 렌더링
                        const rawSubs = middle.subs || [];
                        const sortedSubs = [...rawSubs].sort((a, b) => (a.order || 0) - (b.order || 0));
                        
                        let subsHtml = '';
                        if (sortedSubs.length > 0) {
                            subsHtml = `<ul class="mega-sub-list">` + sortedSubs.map(s => {
                                const sep = link.includes('?') ? '&' : '?';
                                const subLink = `${link}${sep}sub=${encodeURIComponent(s.id)}`;
                                return `<li><a href="${subLink}" class="mega-sub-link">${s.label}</a></li>`;
                            }).join('') + `</ul>`;
                        }

                        middlesHtml += `
                            <div class="mega-col">
                                <a href="${link}" class="mega-col-title">
                                    <span>${middle.label}</span>
                                    <i class="fa-solid fa-angle-right"></i>
                                </a>
                                ${subsHtml}
                            </div>
                        `;
                    }

                    li.innerHTML = `
                        <a href="category.html?id=${mKey}">${major.label}</a>
                        <div class="submenu mega-dropdown">
                            <div class="mega-dropdown-inner">
                                ${middlesHtml}
                            </div>
                        </div>
                    `;"""

if target_old in content:
    content = content.replace(target_old, replacement_new)
    print("Found and replaced target_old successfully!")
else:
    print("target_old NOT found!")

# Also update GNB click listener so clicking sub-links properly stores subId into sessionStorage
target_listener_old = """            // GNB 메뉴 직접 클릭 시 저장된 카테고리 탭 초기화
            gnbUl.addEventListener('click', (e) => {
                const link = e.target.closest('a');
                if (link && link.getAttribute('href') && link.getAttribute('href') !== '#') {
                    const href = link.getAttribute('href');
                    const match = href.match(/(?:id=([^&]+)|([a-z0-9-]+)\.html)/i);
                    if (match) {
                        const targetId = match[1] || match[2];
                        if (targetId) {
                            sessionStorage.removeItem('activeSubTab_' + targetId);
                        }
                    }
                }
            });"""

target_listener_new = """            // GNB 메뉴 직접 클릭 시 서브탭 및 세션스토리지 동기화
            gnbUl.addEventListener('click', (e) => {
                const link = e.target.closest('a');
                if (link && link.getAttribute('href') && link.getAttribute('href') !== '#') {
                    const href = link.getAttribute('href');
                    const match = href.match(/(?:id=([^&]+)|([a-z0-9-]+)\.html)/i);
                    if (match) {
                        const targetId = match[1] || match[2];
                        if (targetId) {
                            const subMatch = href.match(/sub=([^&]+)/);
                            if (subMatch && subMatch[1]) {
                                sessionStorage.setItem('activeSubTab_' + targetId, decodeURIComponent(subMatch[1]));
                            } else {
                                sessionStorage.removeItem('activeSubTab_' + targetId);
                            }
                        }
                    }
                }
            });"""

if target_listener_old in content:
    content = content.replace(target_listener_old, target_listener_new)
    print("Found and replaced target_listener_old successfully!")
else:
    print("target_listener_old NOT found!")

with open(script_path, "w", encoding="utf-8") as f:
    f.write(content)
print("Saved script.js successfully!")
