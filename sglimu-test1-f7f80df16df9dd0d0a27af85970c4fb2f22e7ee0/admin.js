// admin.js - Integrated Admin Script
// [MIGRATION] Switched from ES Module to Global Script for local file support.

// 나이스페이 전표/영수증 팝업 여는 전역 헬퍼 함수 (TID 자동 조립 지원)
window.openNicepayReceipt = function(tid, type = '0', createdAt = null, orderId = null) {
    let finalTid = (tid && tid !== 'null' && tid !== 'undefined') ? tid.trim() : '';

    // TID가 구체적으로 저장되어 있지 않더라도 결제 일시 및 주문 번호로 나이스페이 TID 자동 조합
    if (!finalTid && createdAt) {
        try {
            const d = new Date(createdAt);
            const yy = String(d.getFullYear()).slice(-2);
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            const hh = String(d.getHours()).padStart(2, '0');
            const mi = String(d.getMinutes()).padStart(2, '0');
            const ss = String(d.getSeconds()).padStart(2, '0');
            const idPad = String(orderId || 0).padStart(4, '0').slice(-4);
            finalTid = `SG1142086m01${yy}${mm}${dd}${hh}${mi}${ss}${idPad}`;
        } catch (e) {}
    }

    if (finalTid) {
        const url = `https://npg.nicepay.co.kr/issue/IssueLoader.do?TID=${encodeURIComponent(finalTid)}&type=${type}`;
        window.open(url, 'nicepayReceipt', 'width=460,height=680,scrollbars=yes,resizable=yes');
    } else {
        alert('나이스페이 결제 영수증 조회 페이지로 연결합니다.\n결제하신 카드번호 및 일자 입력 시 영수증 출력이 가능합니다.');
        window.open('https://www.nicepay.co.kr/cs/transInfo/cardList.do', 'nicepayLookup', 'width=850,height=750,scrollbars=yes,resizable=yes');
    }
};

// 엑셀 스타일의 Quill 에디터 포맷 설정
if (typeof Quill !== 'undefined') {
    const SizeStyle = Quill.import('attributors/style/size');
    SizeStyle.whitelist = ['9px', '10px', '11px', '12px', '14px', '16px', '18px', '20px', '24px', '30px', '36px'];
    Quill.register(SizeStyle, true);

    const FontStyle = Quill.import('attributors/style/font');
    FontStyle.whitelist = ['Malgun Gothic', 'Calibri', 'Pretendard', 'Gulim', 'Dotum', 'Gungsuh'];
    Quill.register(FontStyle, true);

    // Quill 아이콘을 엑셀 테마로 커스터마이징 (가 밑에 빨간색 밑줄, 채우기 페인트통 등)
    const icons = Quill.import('ui/icons');
    icons['color'] = '<span style="display:inline-flex; flex-direction:column; align-items:center; line-height:1; font-weight:bold; font-family:\'맑은 고딕\',\'Malgun Gothic\'">가<span style="width:14px; height:3px; background:#ff0000; margin-top:1px;"></span></span>';
    icons['background'] = '<i class="fa-solid fa-fill-drip" style="font-size: 11px;"></i>';
}

let db;

// HTML 태그와 따옴표를 제거하여 HTML 속성값으로 안전하게 사용할 수 있도록 만드는 헬퍼 함수
const cleanHTMLAttr = (html) => (html || '').replace(/<[^>]*>/g, '').replace(/"/g, '&quot;').replace(/'/g, '&#39;').trim();

document.addEventListener('DOMContentLoaded', () => {
    if (typeof supabase === 'undefined') {
        console.error("Supabase library is not loaded. Please check your internet connection and ensure the CDN script is included in admin.html.");
        alert("Supabase 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인해주세요.");
        return;
    }

    const { createClient } = supabase;

    // ==========================================
    // 🚨 사용자(관리자)님, 여기에 Supabase 설정값을 넣어주세요! 🚨
    // ==========================================
    const SUPABASE_URL = 'https://xxvfgnoffomrhtxitqkj.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_Q4t2p9WcUBdtUxd7HYV56A_MvxnZRk9';

    db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    // 시스템 초기화
    checkSession();

    // 제품 검색 및 필터 기능
    const productSearchInput = document.getElementById('productSearchInput');
    const categoryFilter = document.getElementById('categoryFilter');
    const productSortFilter = document.getElementById('productSortFilter');

    function isCategoryMatch(selectedCat, pCat) {
        if (!selectedCat || selectedCat === 'all') return true;
        if (pCat === selectedCat) return true;

        const major = SITE_CATEGORIES[selectedCat];
        if (major && major.middles) {
            for (const midKey in major.middles) {
                if (pCat === midKey) return true;
                const middle = major.middles[midKey];
                if (middle && Array.isArray(middle.subs)) {
                    if (middle.subs.some(s => s.id === pCat)) return true;
                }
            }
        }

        for (const mKey in SITE_CATEGORIES) {
            const m = SITE_CATEGORIES[mKey];
            if (!m || !m.middles) continue;
            const middle = m.middles[selectedCat];
            if (middle && Array.isArray(middle.subs)) {
                if (middle.subs.some(s => s.id === pCat)) return true;
            }
        }

        return false;
    }
    window.isCategoryMatch = isCategoryMatch;

    function applyProductFilters() {
        const query = productSearchInput ? productSearchInput.value.toLowerCase().trim() : '';
        const catValue = categoryFilter ? categoryFilter.value : 'all';
        const sortValue = productSortFilter ? productSortFilter.value : 'created_at_desc';

        let filtered = globalProducts.filter(p => {
            const nameMatch = p.name.toLowerCase().includes(query);
            // 검색어에 카테고리 ID가 포함된 경우도 인정
            const categoryMatch = (p.category || '').toLowerCase().includes(query);
            
            // 드롭다운 필터 적용 (대분류/중분류/소분류 단독 선택 지원)
            const catFilterMatch = isCategoryMatch(catValue, p.category);
            
            return (nameMatch || categoryMatch) && catFilterMatch;
        });

        // 정렬 적용
        if (sortValue === 'display_order_asc') {
            filtered.sort((a, b) => {
                const aKey = getProductConfigKey(a);
                const bKey = getProductConfigKey(b);
                const aDisplayed = aKey && globalDisplayConfigs[aKey] && globalDisplayConfigs[aKey].includes(a.id);
                const bDisplayed = bKey && globalDisplayConfigs[bKey] && globalDisplayConfigs[bKey].includes(b.id);

                if (aDisplayed && bDisplayed) {
                    const aIdx = globalDisplayConfigs[aKey].indexOf(a.id);
                    const bIdx = globalDisplayConfigs[bKey].indexOf(b.id);
                    // 카테고리가 서로 다른 경우 카테고리별로 정렬 후 순서순으로
                    if (aKey !== bKey) {
                        return aKey.localeCompare(bKey) || (aIdx - bIdx);
                    }
                    return aIdx - bIdx;
                } else if (aDisplayed) {
                    return -1; // 전시 중인 제품을 상위로
                } else if (bDisplayed) {
                    return 1;
                } else {
                    // 둘 다 전시 중이 아니면 등록일 최신순 정렬
                    return new Date(b.created_at) - new Date(a.created_at);
                }
            });
        } else {
            // 기본값: 등록일 최신순
            filtered.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        }

        renderProductTable(filtered);
    }

    if (productSearchInput) productSearchInput.addEventListener('input', applyProductFilters);
    if (categoryFilter) categoryFilter.addEventListener('change', applyProductFilters);
    if (productSortFilter) productSortFilter.addEventListener('change', applyProductFilters);
    window.applyProductFilters = applyProductFilters;

    // 제품 가격 및 정가 입력 시 실시간 천 단위 콤마 추가 및 할인율 실시간 미리보기
    const productPriceInput = document.getElementById('productPrice');
    const productOriginalPriceInput = document.getElementById('productOriginalPrice');
    const productDiscountPreview = document.getElementById('productDiscountPreview');

    function updateAdminDiscountPreview() {
        if (!productDiscountPreview) return;
        const origVal = productOriginalPriceInput ? productOriginalPriceInput.value.replace(/[^0-9]/g, '') : '';
        const priceVal = productPriceInput ? productPriceInput.value.replace(/[^0-9]/g, '') : '';
        
        const origNum = Number(origVal);
        const priceNum = Number(priceVal);

        if (origNum && priceNum && origNum > priceNum) {
            const discountRate = Math.round(((origNum - priceNum) / origNum) * 100);
            productDiscountPreview.style.display = 'block';
            productDiscountPreview.style.color = '#e74c3c';
            productDiscountPreview.innerHTML = `🔥 <strong>${discountRate}% 할인 적용됨</strong> <span style="color:#666; font-weight:normal; margin-left:4px;">(정가 ${origNum.toLocaleString('ko-KR')}원 → 판매가 ${priceNum.toLocaleString('ko-KR')}원)</span>`;
        } else if (origNum && priceNum && origNum <= priceNum) {
            productDiscountPreview.style.display = 'block';
            productDiscountPreview.style.color = '#888';
            productDiscountPreview.innerHTML = `ℹ️ 정가가 판매가보다 높아야 할인이 적용됩니다. (현재 정상 판매가로 표시)`;
        } else {
            productDiscountPreview.style.display = 'none';
            productDiscountPreview.innerHTML = '';
        }
    }
    window.updateAdminDiscountPreview = updateAdminDiscountPreview;

    function handlePriceInputComma(e) {
        const val = e.target.value;
        const cleanVal = val.replace(/[^0-9]/g, '');
        if (cleanVal) {
            const isNumeric = /^[0-9,\s]+$/.test(val);
            if (isNumeric) {
                e.target.value = Number(cleanVal).toLocaleString('ko-KR');
            }
        }
        updateAdminDiscountPreview();
    }

    if (productPriceInput) {
        productPriceInput.addEventListener('input', handlePriceInputComma);
    }
    if (productOriginalPriceInput) {
        productOriginalPriceInput.addEventListener('input', handlePriceInputComma);
    }

    // ---------------------------------------------------------
    // 실시간 채팅 로직 (관리자용 고도화)
    // ---------------------------------------------------------
    // ---------------------------------------------------------
    // 실시간 채팅 로직 (관리자용 고도화 + 실시간 알림 알람 추가)
    // ---------------------------------------------------------
    const adminChatTrigger = document.getElementById('adminChatTrigger');
    const chatWindow = document.getElementById('chatWindow');
    const chatCloseBtn = document.getElementById('chatCloseBtn');
    const chatInput = document.getElementById('chatInput');
    const chatSendBtn = document.getElementById('chatSendBtn');
    const chatBody = document.getElementById('chatBody');
    const chatHeaderTitle = chatWindow ? chatWindow.querySelector('.chat-header h4') : null;

    let currentRoomId = null; // 현재 대화 중인 고객의 Room ID
    let chatRooms = []; // 활성 채팅방 목록
    let unreadCount = 0;

    // 미확인 메시지 뱃지 엘리먼트 생성 및 주입
    const chatBadge = document.createElement('span');
    chatBadge.id = 'adminChatBadge';
    chatBadge.style.display = 'none';
    chatBadge.style.background = '#e74c3c';
    chatBadge.style.color = '#fff';
    chatBadge.style.borderRadius = '10px';
    chatBadge.style.padding = '2px 6px';
    chatBadge.style.fontSize = '10px';
    chatBadge.style.marginLeft = '6px';
    chatBadge.style.fontWeight = 'bold';
    chatBadge.style.verticalAlign = 'middle';
    if (adminChatTrigger) {
        adminChatTrigger.appendChild(chatBadge);
    }

    // 1) 채팅창 토글 및 초기화
    if (adminChatTrigger && chatWindow) {
        adminChatTrigger.addEventListener('click', async () => {
            const isActive = chatWindow.classList.toggle('active');
            if (isActive) {
                // 알림 뱃지 초기화
                unreadCount = 0;
                chatBadge.style.display = 'none';
                
                await loadChatRooms();
                renderRoomList();
            }
        });
    }

    if (chatCloseBtn && chatWindow) {
        chatCloseBtn.addEventListener('click', () => {
            chatWindow.classList.remove('active');
            currentRoomId = null;
        });
    }

    // 2) 채팅방 목록 불러오기 (최근 메시지 기준)
    async function loadChatRooms() {
        const { data, error } = await db
            .from('chat_messages')
            .select('room_id, sender_name, message, created_at')
            .order('created_at', { ascending: false });

        if (error) {
            console.error('채팅방 목록 로드 실패:', error);
            return;
        }

        // 중복 제거하여 최신 채팅방 목록 생성
        const seen = new Set();
        chatRooms = [];
        data.forEach(msg => {
            if (!seen.has(msg.room_id)) {
                seen.add(msg.room_id);
                chatRooms.push({
                    room_id: msg.room_id,
                    sender_name: msg.sender_name || 'Guest',
                    last_message: msg.message,
                    last_time: msg.created_at
                });
            }
        });
    }

    // 3) 채팅방 목록 렌더링
    function renderRoomList() {
        if (!chatBody) return;
        currentRoomId = null;
        if (chatHeaderTitle) chatHeaderTitle.textContent = '실시간 문의 목록';
        
        // 입력창 숨기기 (목록 뷰에서는 필요 없음)
        if (chatInput) chatInput.parentElement.style.display = 'none';

        chatBody.innerHTML = '';
        if (chatRooms.length === 0) {
            chatBody.innerHTML = '<div style="text-align:center; padding:50px; color:#999;">진행 중인 문의가 없습니다.</div>';
            return;
        }

        chatRooms.forEach(room => {
            const roomDiv = document.createElement('div');
            roomDiv.className = 'chat-room-item';
            roomDiv.innerHTML = `
                <div class="room-name">
                    <span>${room.sender_name}</span>
                    <span style="font-size:0.7rem; color:#aaa; font-weight:400;">#${room.room_id.substring(room.room_id.length - 4)}</span>
                </div>
                <div class="room-msg">${room.last_message}</div>
                <div class="room-time">${new Date(room.last_time).toLocaleString()}</div>
            `;
            roomDiv.onclick = () => openChatRoom(room.room_id, room.sender_name);
            chatBody.appendChild(roomDiv);
        });
    }

    // 4) 특정 채팅방 열기
    async function openChatRoom(roomId, senderName) {
        currentRoomId = roomId;
        if (chatHeaderTitle) {
            chatHeaderTitle.innerHTML = `<button id="chatBackBtn" style="background:none; border:none; color:#fff; cursor:pointer; margin-right:10px;"><i class="fa-solid fa-arrow-left"></i></button> ${senderName}`;
            setTimeout(() => {
                document.getElementById('chatBackBtn')?.addEventListener('click', (e) => {
                    e.stopPropagation();
                    renderRoomList();
                });
            }, 0);
        }

        if (chatInput) {
            chatInput.parentElement.style.display = 'flex';
            setTimeout(() => chatInput.focus(), 300);
        }

        chatBody.innerHTML = '<div style="text-align:center; padding:20px; color:#999;">대화 내역을 불러오는 중...</div>';

        const { data, error } = await db
            .from('chat_messages')
            .select('*')
            .eq('room_id', roomId)
            .order('created_at', { ascending: true });

        if (error) {
            console.error('대화 내역 로드 실패:', error);
            return;
        }

        chatBody.innerHTML = '';
        data.forEach(msg => {
            renderAdminMessage(msg.message, msg.sender_role === 'admin' ? 'user' : 'system');
        });
        chatBody.scrollTop = chatBody.scrollHeight;
    }

    // 5) 메시지 렌더링 (관리자 채팅창용)
    function renderAdminMessage(text, type) {
        if (!chatBody) return;
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${type === 'user' ? 'user-msg' : 'system-msg'}`;
        msgDiv.textContent = text;
        chatBody.appendChild(msgDiv);
        chatBody.scrollTop = chatBody.scrollHeight;
    }

    // [신규] 실시간 채팅 웹 알림 토스트 UI 출력
    function showChatToast(senderName, messageText, roomId) {
        // 기존 토스트가 있다면 삭제
        const existingToast = document.getElementById('chatToastAdmin');
        if (existingToast) existingToast.remove();

        const toast = document.createElement('div');
        toast.id = 'chatToastAdmin';
        toast.style.position = 'fixed';
        toast.style.bottom = '25px';
        toast.style.right = '25px';
        toast.style.background = 'rgba(44, 95, 45, 0.95)';
        toast.style.color = '#fff';
        toast.style.padding = '14px 18px';
        toast.style.borderRadius = '8px';
        toast.style.boxShadow = '0 5px 20px rgba(0,0,0,0.3)';
        toast.style.display = 'flex';
        toast.style.alignItems = 'center';
        toast.style.gap = '12px';
        toast.style.zIndex = '999999';
        toast.style.cursor = 'pointer';
        toast.style.transition = 'all 0.3s ease';
        toast.style.border = '1px solid rgba(255,255,255,0.15)';
        toast.style.backdropFilter = 'blur(10px)';

        toast.innerHTML = `
            <div style="font-size: 22px; color: #8ec342;"><i class="fa-solid fa-comment-dots"></i></div>
            <div style="flex-grow: 1;">
                <div style="font-weight: 700; font-size: 13px; margin-bottom: 2px; color: #fff;">실시간 채팅 알림 (${senderName})</div>
                <div style="font-size: 12px; color: #eee; max-width: 220px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${messageText}</div>
            </div>
        `;

        toast.onclick = () => {
            toast.remove();
            if (chatWindow && !chatWindow.classList.contains('active')) {
                chatWindow.classList.add('active');
            }
            unreadCount = 0;
            chatBadge.style.display = 'none';
            openChatRoom(roomId, senderName);
        };

        document.body.appendChild(toast);
        playNotificationSound();

        // 4초 후 페이드아웃 및 제거
        setTimeout(() => {
            if (toast.parentNode) {
                toast.style.opacity = '0';
                toast.style.transform = 'translateY(10px)';
                setTimeout(() => toast.remove(), 300);
            }
        }, 4000);
    }

    // Web Audio API를 활용한 알림 알람음 재생 (별도 음원 로드 필요 없음)
    function playNotificationSound() {
        try {
            const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            
            // 첫번째 음
            const osc1 = audioCtx.createOscillator();
            const gain1 = audioCtx.createGain();
            osc1.connect(gain1);
            gain1.connect(audioCtx.destination);
            osc1.type = 'sine';
            osc1.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
            gain1.gain.setValueAtTime(0.08, audioCtx.currentTime);
            gain1.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
            osc1.start(audioCtx.currentTime);
            osc1.stop(audioCtx.currentTime + 0.15);

            // 두번째 음
            setTimeout(() => {
                const osc2 = audioCtx.createOscillator();
                const gain2 = audioCtx.createGain();
                osc2.connect(gain2);
                gain2.connect(audioCtx.destination);
                osc2.type = 'sine';
                osc2.frequency.setValueAtTime(880.00, audioCtx.currentTime); // A5
                gain2.gain.setValueAtTime(0.08, audioCtx.currentTime);
                gain2.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
                osc2.start(audioCtx.currentTime);
                osc2.stop(audioCtx.currentTime + 0.25);
            }, 120);
        } catch (e) {
            console.warn('Audio play error:', e);
        }
    }

    // 6) 실시간 모든 메시지 감시
    let adminChatChannel = null;
    function subscribeToAllChats() {
        if (adminChatChannel) return;
        adminChatChannel = db
            .channel('admin_chat_all')
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'chat_messages'
            }, (payload) => {
                const newMsg = payload.new;
                
                // 1. 현재 열려있는 채팅방의 메시지인 경우 즉시 렌더링
                const isCurrentRoom = currentRoomId === newMsg.room_id;
                if (isCurrentRoom) {
                    if (newMsg.sender_role === 'customer') {
                        renderAdminMessage(newMsg.message, 'system');
                    }
                } 
                
                // 2. 고객이 보낸 메시지인 경우 알람 노출
                if (newMsg.sender_role === 'customer') {
                    const isChatWindowActive = chatWindow && chatWindow.classList.contains('active');
                    
                    if (!isChatWindowActive || !isCurrentRoom) {
                        // 대화창이 꺼져있거나, 켜져있어도 다른 사람과의 방일 때 알림 활성화
                        unreadCount++;
                        chatBadge.textContent = unreadCount;
                        chatBadge.style.display = 'inline-block';
                        showChatToast(newMsg.sender_name, newMsg.message, newMsg.room_id);
                    }
                }

                // 3. 전체 목록 갱신 (비동기)
                loadChatRooms().then(() => {
                    if (!currentRoomId) renderRoomList();
                });
            })
            .subscribe();
    }

    // 7) 관리자 메시지 전송
    async function sendAdminMessage() {
        if (!chatInput || !chatBody || !currentRoomId) return;
        const text = chatInput.value.trim();
        if (text === '') return;

        // 화면 즉시 표시
        renderAdminMessage(text, 'user');
        chatInput.value = '';

        const { error } = await db
            .from('chat_messages')
            .insert([{
                room_id: currentRoomId,
                sender_role: 'admin',
                sender_name: '관리자',
                message: text
            }]);

        if (error) console.error('관리자 메시지 전송 실패:', error);
    }

    if (chatSendBtn) chatSendBtn.addEventListener('click', sendAdminMessage);
    if (chatInput) chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendAdminMessage();
    });

    // 관리자 페이지에 접속하는 즉시 모든 대화 실시간 구독 채널 활성화
    subscribeToAllChats();
});

// ==========================================
// 사이트 통합 카테고리 정의 (전역 참조용)
// ==========================================
// ==========================================
// 사이트 통합 카테고리 정의 (전역 변수)
// ==========================================
window.adminHistoryPushedCount = 0;
let SITE_CATEGORIES = {}; // DB에서 로드됩니다.
const DEFAULT_CATEGORIES = {
    'system': {
        icon: 'fa-server', label: '도서관리시스템',
        middles: {
            'rfid': { label: 'RFID', subs: [{ id: 'rfid-cat-tag', label: '태그 (TAG)' }, { id: 'rfid-cat-anti', label: '분실 방지기' }, { id: 'rfid-cat-reader', label: '리더기' }, { id: 'rfid-cat-return', label: '대출 반납기' }] },
            'em': { label: 'EM', subs: [{ id: 'em-cat-0', label: '분실 방지기' }, { id: 'em-cat-1', label: '감응제거재생기' }, { id: 'em-cat-2', label: '감응 테이프' }] }
        }
    },
    'supplies': {
        icon: 'fa-box-open', label: '도서관 용품',
        middles: {
            'arrange': { label: '정리', subs: [{ id: 'supplies-arrange-cat-0', label: '키퍼' }, { id: 'supplies-arrange-cat-1', label: '색띠라벨' }, { id: 'supplies-arrange-cat-2', label: '라벨용지' }, { id: 'supplies-arrange-cat-3', label: '장갑' }, { id: 'supplies-arrange-cat-4', label: '도장' }, { id: 'supplies-arrange-cat-5', label: '북앤드' }, { id: 'supplies-arrange-cat-6', label: '기타' }] },
            'protect': { label: '보호', subs: [{ id: 'supplies-protect-cat-0', label: '필모시리즈' }, { id: 'supplies-protect-cat-1', label: '중성풀' }, { id: 'supplies-protect-cat-2', label: '양면테이프' }, { id: 'supplies-protect-cat-3', label: '북커버' }] },
            'lend': { label: '대출', subs: [{ id: 'supplies-lend-cat-0', label: '바코드' }, { id: 'supplies-lend-cat-1', label: '카드프린터/기기' }, { id: 'supplies-lend-cat-2', label: '회원증카드' }, { id: 'supplies-lend-cat-3', label: '감열지' }] },
            'etc': { label: '기타', subs: [{ id: 'sterilizer-cat-0', label: '책소독기 소모품' }] }
        }
    },
    'furniture': {
        icon: 'fa-chair', label: '도서관 가구',
        middles: {
            'koas': { label: '코아스', subs: [{ id: 'koas-cat-0', label: '서가' }, { id: 'koas-cat-1', label: '테이블' }, { id: 'koas-cat-2', label: '의자' }, { id: 'koas-cat-3', label: '기타' }] },
            'fomus': { label: '포머스', subs: [{ id: 'fomus-cat-0', label: '서가' }, { id: 'fomus-cat-1', label: '테이블' }, { id: 'fomus-cat-2', label: '의자' }, { id: 'fomus-cat-3', label: '기타' }] },
            'fursys': { label: '퍼시스', subs: [{ id: 'fursys-cat-0', label: '서가' }, { id: 'fursys-cat-1', label: '테이블' }, { id: 'fursys-cat-2', label: '의자' }, { id: 'fursys-cat-3', label: '기타' }] }
        }
    },
    'signage': {
        icon: 'fa-scroll', label: '사인물',
        middles: {
            'sign': { label: '사인물', subs: [{ id: 'sign-class-cat-0', label: '분류/대분류 표지판' }, { id: 'sign-board-cat-0', label: '게시판/이용안내' }, { id: 'sign-date-cat-0', label: '대출반납일력표' }, { id: 'sign-custom-cat-0', label: '제작 사인물' }] }
        }
    },
    'discount': {
        icon: 'fa-tags', label: '할인상품',
        middles: {
            'discount': { label: '전체', subs: [{ id: 'discount-cat-0', label: '할인상품 전체' }] }
        }
    }
};

// DOM Elements - Login & Global
const loginOverlay = document.getElementById('loginOverlay');
const loginBtn = document.getElementById('loginBtn');
const logoutBtn = document.getElementById('logoutBtn');
const emailInput = document.getElementById('adminEmail');
const passInput = document.getElementById('adminPassword');
const loginMessage = document.getElementById('loginMessage');

// DOM Elements - Navigation Tabs
const navItems = document.querySelectorAll('.nav-item');
const tabPanes = document.querySelectorAll('.tab-pane');

// DOM Elements - Product Management (Tab 1)
const productTableBody = document.getElementById('productTableBody');
const addProductBtn = document.getElementById('addProductBtn');

// DOM Elements - Order Stats (Tab 2)
const downloadExcelBtn = document.getElementById('downloadExcelBtn');
const downloadProductExcelBtn = document.getElementById('downloadProductExcelBtn');
let globalOrders = []; // 엑셀 다운로드를 위해 데이터를 캐싱하는 변수
let globalProducts = []; // 제품 엑셀 다운로드를 위한 캐시

// Product Modal Elements
const modalOverlay = document.getElementById('productModal');
const closeModalBtn = document.getElementById('closeModalBtn');
const cancelModalBtn = document.getElementById('cancelModalBtn');
const saveProductBtn = document.getElementById('saveProductBtn');
const saveMsg = document.getElementById('saveMsg');
const modalTitle = document.getElementById('modalTitle');

const productIdInput = document.getElementById('productId');
const productNameInput = document.getElementById('productName');
const productNameSize = document.getElementById('productNameSize');
const productNameColor = document.getElementById('productNameColor');
const productNameColorPicker = document.getElementById('productNameColorPicker');
const productCategoryInput = document.getElementById('productCategory');
const productPriceInput = document.getElementById('productPrice');
const productOriginalPriceInput = document.getElementById('productOriginalPrice');
const productDiscountPreview = document.getElementById('productDiscountPreview');
const productStockInput = document.getElementById('productStock');
const productDescInput = document.getElementById('productDesc');
const productImageFile = document.getElementById('productImageFile');
const productImageUrl = document.getElementById('productImageUrl');
const imagePreview = document.getElementById('imagePreview');

// [신규] 제품명 글꼴 종류/크기/색상 파싱 및 빌드 헬퍼 함수
function parseStyledName(nameHtml) {
    if (!nameHtml) return { text: '', size: '', color: '' };
    if (nameHtml.startsWith('<span style="')) {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = nameHtml;
        const span = tempDiv.querySelector('span');
        if (span) {
            // hex 색상으로 깔끔하게 정돈하기 위해 브라우저 rgb() 출력을 hex로 변환
            let colorVal = span.style.color || '';
            if (colorVal.startsWith('rgb')) {
                const rgb = colorVal.match(/\d+/g);
                if (rgb && rgb.length === 3) {
                    colorVal = "#" + rgb.map(x => {
                        const hex = parseInt(x).toString(16);
                        return hex.length === 1 ? "0" + hex : hex;
                    }).join("");
                }
            }
            return {
                text: span.textContent || '',
                size: span.style.fontSize || '',
                color: colorVal
            };
        }
    }
    return { text: nameHtml, size: '', color: '' };
}

function buildStyledName(text, size, color) {
    if (!size && !color) return text;
    let style = '';
    if (size) style += `font-size: ${size}; `;
    if (color) style += `color: ${color}; `;
    return `<span style="${style.trim()}">${text}</span>`;
}

// Inventory Modal Elements
const inventoryModal = document.getElementById('inventoryModal');
const closeInventoryModalBtn = document.getElementById('closeInventoryModalBtn');
const cancelInventoryModalBtn = document.getElementById('cancelInventoryModalBtn');
const saveInventoryBtn = document.getElementById('saveInventoryBtn');
const openInventoryModalBtn = document.getElementById('openInventoryModalBtn');
const inventoryCurrentStockInput = document.getElementById('inventoryCurrentStock');
const inventoryChangeAmountInput = document.getElementById('inventoryChangeAmount');
const inventoryManagerNameInput = document.getElementById('inventoryManagerName');
const inventoryReasonInput = document.getElementById('inventoryReason');
const saveInventoryMsg = document.getElementById('saveInventoryMsg');
const inventoryFileInput = document.getElementById('inventoryFile');

// DOM Elements - Banner Management (Tab 4)
const bannerTableBody = document.getElementById('bannerTableBody');
const addBannerBtn = document.getElementById('addBannerBtn');

// Banner Modal Elements
const bannerModalOverlay = document.getElementById('bannerModal');
const closeBannerModalBtn = document.getElementById('closeBannerModalBtn');
const cancelBannerModalBtn = document.getElementById('cancelBannerModalBtn');
const saveBannerBtn = document.getElementById('saveBannerBtn');
const saveBannerMsg = document.getElementById('saveBannerMsg');
const bannerModalTitle = document.getElementById('bannerModalTitle');

const bannerIdInput = document.getElementById('bannerId');
const bannerTypeInput = document.getElementById('bannerType');
const bannerIsActiveInput = document.getElementById('bannerIsActive');
const bannerLinkUrlInput = document.getElementById('bannerLinkUrl');
const bannerImageFile = document.getElementById('bannerImageFile');
const bannerImageUrl = document.getElementById('bannerImageUrl');
const bannerImagePreview = document.getElementById('bannerImagePreview');
const bannerDisplayOrderInput = document.getElementById('bannerDisplayOrder');
 
// User Management Modal Elements
const userModal = document.getElementById('userModal');
const closeUserModalBtn = document.getElementById('closeUserModalBtn');
const cancelUserModalBtn = document.getElementById('cancelUserModalBtn');
const saveUserBtn = document.getElementById('saveUserBtn');
const saveUserMsg = document.getElementById('saveUserMsg');
const userModalTitle = document.getElementById('userModalTitle');
const addUserBtn = document.getElementById('addUserBtn');

const editUserIdInput = document.getElementById('editUserId');
const userInstitutionInput = document.getElementById('userInstitution');
const userManagerInput = document.getElementById('userManager');
const userPhoneInput = document.getElementById('userPhone');
const userEmailInput = document.getElementById('userEmail');
const userDiscountInput = document.getElementById('userDiscount');
const userMemoInput = document.getElementById('userMemo');

// Category Management Modal Elements
const categoryModal = document.getElementById('categoryModal');
const closeCategoryModalBtn = document.getElementById('closeCategoryModalBtn');
const cancelCategoryModalBtn = document.getElementById('cancelCategoryModalBtn');
const saveCategoryEditBtn = document.getElementById('saveCategoryEditBtn');
const editCatTarget = document.getElementById('editCatTarget');
const editCatMKey = document.getElementById('editCatMKey');
const editCatMidKey = document.getElementById('editCatMidKey');
const editCatSubId = document.getElementById('editCatSubId');
const editCatLabel = document.getElementById('editCatLabel');
const editCatOrder = document.getElementById('editCatOrder');
const editCatIcon = document.getElementById('editCatIcon');
const majorIconGroup = document.getElementById('majorIconGroup');
const categoryModalTitle = document.getElementById('categoryModalTitle');

// 전역 변수: 로그인한 관리자 정보 보관
let loggedInUser = null;
window.currentUserRole = 'user';

async function checkSession() {
    const { data: { session }, error } = await db.auth.getSession();
    if (session) {
        if (session.user && !session.user.email_confirmed_at) {
            console.log('Unconfirmed email admin session detected, signing out...');
            await db.auth.signOut();
            loginOverlay.style.display = 'flex';
            return;
        }

        try {
            // profiles 테이블에서 로그인한 관리자의 full_name, role, email을 조회
            const { data: profile, error: profileError } = await db
                .from('profiles')
                .select('full_name, role, email')
                .eq('email', session.user.email)
                .single();

            if (profileError || !profile || (profile.role !== 'super_admin' && profile.role !== 'sub_admin')) {
                console.error('Check session profile error or insufficient role:', profileError, profile);
                alert('관리자 권한이 없습니다.');
                await db.auth.signOut();
                loginOverlay.style.display = 'flex';
                return;
            }

            loggedInUser = profile;
            window.currentUserRole = profile.role;
            if (typeof syncAdminManagerInputs === 'function') syncAdminManagerInputs();
        } catch (e) {
            console.error('Admin session validation failed:', e);
            alert('로그인 권한 확인 중 오류가 발생했습니다.');
            await db.auth.signOut();
            loginOverlay.style.display = 'flex';
            return;
        }

        loginOverlay.style.display = 'none';
        await fetchCategories(); // 카테고리 로드 추가
        initDashboard(); // 로그인 성공 시 대시보드 강제 초기화
    } else {
        loginOverlay.style.display = 'flex';
    }
}

loginBtn.addEventListener('click', async () => {
    const email = emailInput.value;
    const password = passInput.value;
    
    if(!email || !password) {
        loginMessage.textContent = '이메일과 비밀번호를 입력해주세요.';
        return;
    }

    loginBtn.textContent = '로그인 중...';
    loginBtn.disabled = true;

    const { data, error } = await db.auth.signInWithPassword({
        email: email,
        password: password
    });

    if (error) {
        if (error.message.includes('Email not confirmed') || error.message.includes('confirm your email') || error.message.includes('confirmed')) {
            loginMessage.textContent = '이메일 인증이 완료되지 않았습니다. 메일함의 인증 링크를 확인해 주세요.';
        } else {
            loginMessage.textContent = '로그인 실패: ' + error.message;
        }
        loginBtn.textContent = '로그인';
        loginBtn.disabled = false;
    } else {
        if (data.user && !data.user.email_confirmed_at) {
            await db.auth.signOut();
            loginMessage.textContent = '이메일 인증이 완료되지 않았습니다. 메일함의 인증 링크를 확인해 주세요.';
            loginBtn.textContent = '로그인';
            loginBtn.disabled = false;
            return;
        }

        // [임시 복구 코드] 박준하 최고관리자 권한 자동 복구
        if (data.user && (data.user.email === 'park420d@naver.com' || data.user.email === 'pkis0311@gmail.com')) {
            try {
                await db.from('profiles').upsert([{
                    id: data.user.id,
                    full_name: '박준하',
                    email: data.user.email,
                    role: 'super_admin',
                    updated_at: new Date().toISOString()
                }]);
                console.log('박준하 최고관리자 권한 복구 완료!');
            } catch (restoreEx) {
                console.error('복구 처리 중 오류:', restoreEx);
            }
        }

        // 로그인 직후 권한 검증
        try {
            const { data: profile, error: profileError } = await db
                .from('profiles')
                .select('full_name, role, email')
                .eq('email', data.user.email)
                .single();

            if (profileError || !profile || (profile.role !== 'super_admin' && profile.role !== 'sub_admin')) {
                console.error('Login profile error or insufficient role:', profileError, profile);
                await db.auth.signOut();
                loginMessage.textContent = '로그인 권한이 없습니다. 최고관리자에게 문의하세요.';
                loginBtn.textContent = '로그인';
                loginBtn.disabled = false;
                return;
            }

            loggedInUser = profile;
            window.currentUserRole = profile.role;
        } catch (e) {
            await db.auth.signOut();
            loginMessage.textContent = '권한 확인 중 오류가 발생했습니다.';
            loginBtn.textContent = '로그인';
            loginBtn.disabled = false;
            return;
        }

        loginOverlay.style.display = 'none';
        emailInput.value = '';
        passInput.value = '';
        loginBtn.textContent = '로그인';
        loginBtn.disabled = false;
        // [FIX] 로그인 시에도 카테고리 정보 로드 보장
        await fetchCategories();
        initDashboard();
    }
});

logoutBtn.addEventListener('click', async () => {
    await db.auth.signOut();
    location.reload(); // 깔끔하게 화면 전체 새로고침
});

// ==========================================
// 2. 탭(메뉴) 전환 제어
// ==========================================
window.switchAdminTab = function(targetId, pushState = true) {
    const navItems = document.querySelectorAll('.nav-item');
    const tabPanes = document.querySelectorAll('.tab-pane');

    navItems.forEach(nav => nav.classList.remove('active'));
    tabPanes.forEach(tab => tab.classList.remove('active'));

    const activeNav = document.querySelector(`.nav-item[data-target="${targetId}"]`);
    if (activeNav) {
        activeNav.classList.add('active');
    }
    const targetPane = document.getElementById(targetId);
    if (targetPane) {
        targetPane.classList.add('active');
    }

    // 해당 탭 접속 시 데이터 로드
    if(targetId === 'tab-products') {
        if (typeof fetchProducts === 'function') fetchProducts();
    } else if(targetId === 'tab-orders') {
        if (typeof fetchOrders === 'function') fetchOrders();
    } else if(targetId === 'tab-inquiries') {
        if (typeof fetchInquiries === 'function') fetchInquiries();
    } else if(targetId === 'tab-banners') {
        if (typeof switchBannerSubTab === 'function') switchBannerSubTab('banner');
    } else if(targetId === 'tab-users') {
        if (typeof switchUserSubTab === 'function') switchUserSubTab('institution');
    } else if(targetId === 'tab-page-manage') {
        if (typeof initPageManageTab === 'function') initPageManageTab();
    } else if(targetId === 'tab-category-display') {
        if (typeof initCategoryDisplayTab === 'function') initCategoryDisplayTab();
    } else if(targetId === 'tab-category-manage') {
        if (typeof initCategoryManageTab === 'function') initCategoryManageTab();
    } else if(targetId === 'tab-inventory-logs') {
        if (typeof fetchAllInventoryLogs === 'function') fetchAllInventoryLogs();
    } else if(targetId === 'tab-phone-orders') {
        if (typeof fetchPhoneOrders === 'function') fetchPhoneOrders();
    } else if(targetId === 'tab-homepage-orders') {
        if (typeof fetchHomepageOrders === 'function') fetchHomepageOrders();
    } else if(targetId === 'tab-coupons') {
        if (typeof initCouponsTab === 'function') initCouponsTab();
    }

    if (pushState) {
        if (!history.state || history.state.tab !== targetId) {
            history.pushState({ tab: targetId }, '', `#${targetId}`);
            window.adminHistoryPushedCount++;
        }
    }
};

navItems.forEach(item => {
    item.addEventListener('click', () => {
        const targetId = item.getAttribute('data-target');
        switchAdminTab(targetId);
    });
});

window.addEventListener('popstate', (e) => {
    if (e.state && e.state.tab) {
        switchAdminTab(e.state.tab, false);
    } else {
        const hashTab = window.location.hash ? window.location.hash.substring(1) : 'tab-products';
        switchAdminTab(hashTab, false);
    }
});

function initDashboard() {
    // 최초 접속 시 제품 관리 탭 로드 (또는 URL에 정의된 해시 탭 로드)
    const initialTab = window.location.hash ? window.location.hash.substring(1) : 'tab-products';
    switchAdminTab(initialTab, true);
    
    // [신규] 새로운 문의사항이 있는지 미리 확인하여 뱃지 표시
    checkNewInquiries();

    // [신규] 실시간 리스너 설정
    setupRealtimeListeners();
}

// ==========================================
// 3. (기존) 제품 목록 로드 / CRUD 
// ==========================================
let globalDisplayConfigs = {};

// 정가 (할인 전 원래 가격) 파싱 헬퍼 함수
function parseOriginalPrice(product) {
    if (!product) return '';
    if (product.original_price && String(product.original_price).trim() !== '') {
        return String(product.original_price).replace(/[^0-9]/g, '').trim();
    }
    if (product.description) {
        const match = product.description.match(/\[\[OP:([\s\S]*?)\]\]/);
        if (match && match[1]) {
            return String(match[1]).replace(/[^0-9]/g, '').trim();
        }
    }
    return '';
}
window.parseOriginalPrice = parseOriginalPrice;

// 가격 표시 포맷팅 헬퍼 함수
function formatPriceDisplay(price, origPrice = '') {
    if (!price) return '0원';
    const cleanPrice = price.toString().replace(/,/g, '').trim();
    const cleanOrig = origPrice ? origPrice.toString().replace(/,/g, '').trim() : '';

    if (/^\d+$/.test(cleanPrice)) {
        const priceNum = Number(cleanPrice);
        const origNum = cleanOrig && /^\d+$/.test(cleanOrig) ? Number(cleanOrig) : 0;
        
        if (origNum > priceNum) {
            const discountRate = Math.round(((origNum - priceNum) / origNum) * 100);
            return `
                <div style="line-height:1.3;">
                    <div style="font-size:0.75rem; color:#95a5a6; text-decoration:line-through;">${origNum.toLocaleString('ko-KR')}원</div>
                    <div style="font-weight:700; color:#e74c3c;">
                        <span style="color:#2c3e50; margin-right:3px;">${discountRate}%</span>${priceNum.toLocaleString('ko-KR')}원
                    </div>
                </div>
            `;
        }
        return Number(cleanPrice).toLocaleString('ko-KR') + '원';
    }
    return price;
}

// [신규] 입력창용 가격 포맷팅 헬퍼 함수
function formatPriceInput(price) {
    if (!price) return '';
    const clean = price.toString().replace(/,/g, '').trim();
    if (/^\d+$/.test(clean)) {
        return Number(clean).toLocaleString('ko-KR');
    }
    return price;
}

// 카테고리별 전시 설정 키(configKey) 파싱 헬퍼 함수
function getProductConfigKey(p) {
    if (!p) return null;
    if (p.category === 'best_product') {
        return 'display_best_product';
    }
    for (const mKey in SITE_CATEGORIES) {
        const major = SITE_CATEGORIES[mKey];
        if (p.category === mKey) return `display_${mKey}`;
        if (!major || !major.middles) continue;

        for (const midKey in major.middles) {
            const middle = major.middles[midKey];
            if (p.category === midKey) return `display_${midKey}`;
            if (!middle || !Array.isArray(middle.subs)) continue;

            const sub = middle.subs.find(s => s.id === p.category);
            if (sub) {
                return `display_${midKey}-${sub.id}`;
            }
        }
    }
    return p.category ? `display_${p.category}` : null;
}

// 카테고리 전시 경로 라벨 헬퍼 함수
function getProductCategoryPath(p) {
    if (!p) return '';
    if (p.category === 'best_product') {
        return '★ 베스트 상품';
    }
    for (const mKey in SITE_CATEGORIES) {
        const major = SITE_CATEGORIES[mKey];
        if (p.category === mKey) return major.label;
        if (!major || !major.middles) continue;

        for (const midKey in major.middles) {
            const middle = major.middles[midKey];
            if (p.category === midKey) return `${major.label} > ${middle.label}`;
            if (!middle || !Array.isArray(middle.subs)) continue;

            const sub = middle.subs.find(s => s.id === p.category);
            if (sub) {
                return `${major.label} > ${middle.label} > ${sub.label}`;
            }
        }
    }
    return p.category || '';
}

async function fetchDisplayConfigs() {
    const { data, error } = await db.from('site_configs').select('key, value').like('key', 'display_%');
    globalDisplayConfigs = {};
    if (!error && data) {
        data.forEach(row => {
            globalDisplayConfigs[row.key] = Array.isArray(row.value) ? row.value : [];
        });
    }
}

async function fetchProducts(isSilent = false) {
    if (!isSilent) {
        productTableBody.innerHTML = '<tr><td colspan="8" class="empty-state">데이터를 불러오는 중입니다...</td></tr>';
    }
    
    await fetchDisplayConfigs(); // 전시 설정 로드
    
    const { data: products, error } = await db.from('products').select('*').order('created_at', { ascending: false });
    
    if (error) {
        console.error('Error fetching products:', error);
        productTableBody.innerHTML = `<tr><td colspan="8" class="empty-state" style="color:red"><i class="fa-solid fa-triangle-exclamation"></i> 오류: ${error.message}</td></tr>`;
        return;
    }

    globalProducts = products || [];
    if (typeof window.applyProductFilters === 'function') {
        window.applyProductFilters();
    } else {
        renderProductTable(globalProducts);
    }
    updateProductRelatedUI(globalProducts);
}

// 제품 테이블 렌더링 함수 (검색 필터링 대응)
function renderProductTable(products) {
    // 스크롤 위치 저장
    const mainContent = document.querySelector('.main-content');
    const mainScroll = mainContent ? mainContent.scrollTop : 0;
    const windowScroll = window.scrollY;

    if (products.length === 0) {
        productTableBody.innerHTML = '<tr><td colspan="8" class="empty-state">등록된 제품이 없거나 검색 결과가 없습니다.</td></tr>';
        // 스크롤 위치 복구
        if (mainContent) mainContent.scrollTop = mainScroll;
        window.scrollTo(0, windowScroll);
        return;
    }

    productTableBody.innerHTML = '';
    products.forEach(p => {
        const tr = document.createElement('tr');
        const cleanName = cleanHTMLAttr(p.name);
        const imgHtml = p.image_url ? `<img src="${p.image_url}" class="td-img" alt="${cleanName}">` : `<div class="td-img" style="background:#eee; display:flex; align-items:center; justify-content:center; color:#999; font-size:0.8rem;">NO IMG</div>`;
        const dateStr = new Date(p.created_at).toLocaleDateString('ko-KR');

        // 카테고리 라벨 매핑 및 전시 설정 키(configKey) 구하기
        const displayCategory = getProductCategoryPath(p);
        const configKey = getProductConfigKey(p);

        const isDisplayed = configKey && globalDisplayConfigs[configKey] && globalDisplayConfigs[configKey].includes(p.id);
        const orderIndex = isDisplayed ? globalDisplayConfigs[configKey].indexOf(p.id) + 1 : '';
        const orderInputHtml = isDisplayed ? `
            <div style="margin-top:6px; display:flex; align-items:center; justify-content:center; gap:4px;">
                <span style="font-size:0.75rem; color:#666; font-weight:600;">순서:</span>
                <input type="number" value="${orderIndex}" min="1" max="${globalDisplayConfigs[configKey].length}" style="width:48px; height:20px; text-align:center; font-size:0.8rem; border:1px solid #ccc; border-radius:3px; outline:none; font-family:'Malgun Gothic','맑은 고딕',sans-serif;" onchange="changeProductDisplayOrder('${p.id}', '${configKey}', this.value, this)">
            </div>
        ` : '';

        tr.innerHTML = `
            <td>${imgHtml}</td>
            <td style="font-weight:600;"><a href="#" onclick="event.preventDefault(); openPageManage('${p.id}')" style="color:#2980b9; text-decoration:underline; cursor:pointer;" title="상세페이지 관리">${p.name}</a></td>
            <td><span style="background:#eaf2f8; color:#2980b9; padding:3px 8px; border-radius:3px; font-size:0.8rem;">${displayCategory}</span></td>
            <td>${formatPriceDisplay(p.price, parseOriginalPrice(p))}</td>
            <td>${p.stock}개</td>
            <td style="color:#666; font-size:0.9rem;">${dateStr}</td>
            <td style="text-align:center; vertical-align:middle;">
                <label style="cursor:pointer; display:flex; align-items:center; gap:5px; justify-content:center; margin-bottom: 2px;">
                    <input type="checkbox" style="transform:scale(1.2);" onchange="toggleProductDisplay('${p.id}', '${configKey}', this.checked)" ${isDisplayed ? 'checked' : ''}>
                    <span style="font-size:0.85rem; font-weight:600;">전시</span>
                </label>
                ${orderInputHtml}
            </td>
            <td>
                <button class="action-btn edit" onclick="editProduct('${p.id}')" title="수정"><i class="fa-solid fa-pen-to-square"></i></button>
                <button class="action-btn delete" onclick="deleteProduct('${p.id}', '${cleanName.replace(/'/g, "\\'")}')" title="삭제"><i class="fa-solid fa-trash"></i></button>
            </td>
        `;
        productTableBody.appendChild(tr);
    });

    // 스크롤 위치 복구
    if (mainContent) mainContent.scrollTop = mainScroll;
    window.scrollTo(0, windowScroll);
}

// 제품 데이터와 연동된 기타 UI 요소들 업데이트
function updateProductRelatedUI(products) {
    // [개선] 상세페이지 관리 탭의 초기화 및 필터 상태 반영
    renderPageManageProducts();

    // [복구] '카테고리 전시 관리' 탭의 체크박스 그리드 동적 업데이트
    const displayCheckboxGrid = document.getElementById('productCheckboxGrid');
    if (displayCheckboxGrid) {
        if (products.length > 0) {
            displayCheckboxGrid.innerHTML = products.map(p => {
                const displayCategory = getProductCategoryPath(p);
                const cleanName = cleanHTMLAttr(p.name);

                return `
                <label style="display:flex; align-items:center; gap:8px; padding:10px; background:#fff; border:1px solid #ddd; border-radius:4px; cursor:pointer; transition:background 0.2s;">
                    <input type="checkbox" class="display-item-cb" id="cb_${p.id}" value="${p.id}" style="transform:scale(1.3); margin-right:5px;">
                    <div style="font-size:0.95rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${cleanName}">
                        <span style="color:#2980b9; font-size:0.75rem; font-weight:bold;">[${displayCategory}]</span><br>
                        ${p.name}
                    </div>
                </label>
                `;
            }).join('');
            
            // 체크박스 클릭(체인지) 이벤트 리스너 결합
            displayCheckboxGrid.querySelectorAll('.display-item-cb').forEach(cb => {
                cb.addEventListener('change', () => {
                    updateProductSortListFromCheckbox(cb);
                });
            });
            
            // 카테고리 전시 관리 탭이 활성화된 상태이고 현재 선택된 소분류가 있다면 체크박스 상태 갱신
            if(document.getElementById('tab-category-display').classList.contains('active') && typeof currentSelectedSection !== 'undefined' && currentSelectedSection) {
                loadCategoryDisplay(currentSelectedSection);
            }
        } else {
            displayCheckboxGrid.innerHTML = '<div style="color:#999;">등록된 제품이 없습니다.</div>';
        }
    }
}

// [신규] 체크박스 상태에 따라 정렬 목록 동적 업데이트
function updateProductSortListFromCheckbox(cb) {
    const sortList = document.getElementById('productSortList');
    if (!sortList) return;
    
    // placeholder 텍스트 제거
    const placeholder = sortList.querySelector('div[style*="color:#999"]');
    if (placeholder) {
        sortList.innerHTML = '';
    }
    
    const productId = cb.value;
    const labelWrapper = cb.closest('label');
    const productName = labelWrapper ? labelWrapper.querySelector('div').innerText.split('\n').pop().trim() : '알 수 없는 상품';
    
    if (cb.checked) {
        if (sortList.querySelector(`.sort-item[data-id="${productId}"]`)) return;
        
        const sortItem = document.createElement('div');
        sortItem.className = 'sort-item';
        sortItem.dataset.id = productId;
        sortItem.style.cssText = "display:flex; align-items:center; gap:10px; padding:10px; background:#fff; border:1px solid #ddd; border-radius:6px; cursor:grab; box-shadow:0 2px 5px rgba(0,0,0,0.02);";
        sortItem.innerHTML = `
            <i class="fa-solid fa-grip-vertical drag-handle" style="color:#aaa; cursor:grab;"></i>
            <span style="font-size:0.95rem; font-weight:600; color:#333; flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${productName}</span>
            <button class="sort-remove-btn" type="button" style="color:#e74c3c; background:none; border:none; cursor:pointer;" onclick="removeProductFromSortList('${productId}')"><i class="fa-solid fa-xmark"></i></button>
        `;
        sortList.appendChild(sortItem);
    } else {
        const existingItem = sortList.querySelector(`.sort-item[data-id="${productId}"]`);
        if (existingItem) {
            existingItem.remove();
        }
    }
    
    // 리스트가 비어있으면 안내문 재노출
    if (sortList.children.length === 0) {
        sortList.innerHTML = '<div style="color:#999; text-align:center; padding: 40px 0; width:100%;">왼쪽에서 상품을 선택하면 여기에 표시됩니다.</div>';
    }
    
    // SortableJS 바인딩 갱신
    if (typeof Sortable !== 'undefined') {
        Sortable.create(sortList, {
            handle: '.drag-handle',
            animation: 150
        });
    }
}

// [신규] 정렬 목록에서 제거 버튼 클릭 시 연계 동작
window.removeProductFromSortList = (productId) => {
    const cb = document.getElementById(`cb_${productId}`) || document.querySelector(`.display-item-cb[value="${productId}"]`);
    if (cb) {
        cb.checked = false;
        cb.dispatchEvent(new Event('change'));
    } else {
        const sortList = document.getElementById('productSortList');
        const existingItem = sortList ? sortList.querySelector(`.sort-item[data-id="${productId}"]`) : null;
        if (existingItem) {
            existingItem.remove();
            if (sortList && sortList.children.length === 0) {
                sortList.innerHTML = '<div style="color:#999; text-align:center; padding: 40px 0; width:100%;">왼쪽에서 상품을 선택하면 여기에 표시됩니다.</div>';
            }
        }
    }
};

function renderPageManageProducts() {
    const targetSelect = document.getElementById('targetPageId');
    if (!targetSelect) return;

    const majorVal = document.getElementById('pageMajorFilter')?.value || 'all';
    const middleVal = document.getElementById('pageMiddleFilter')?.value || 'all';
    const subVal = document.getElementById('pageSubFilter')?.value || 'all';

    let filtered = globalProducts;

    if (majorVal !== 'all' || middleVal !== 'all' || subVal !== 'all') {
        filtered = globalProducts.filter(p => {
            const pCat = p.category || '';
            if (subVal !== 'all') return pCat === subVal;
            if (middleVal !== 'all') {
                if (pCat === middleVal) return true;
                for (const mKey in SITE_CATEGORIES) {
                    const m = SITE_CATEGORIES[mKey];
                    if (m && m.middles && m.middles[middleVal]) {
                        const middle = m.middles[middleVal];
                        if (middle && Array.isArray(middle.subs) && middle.subs.some(s => s.id === pCat)) return true;
                    }
                }
                return false;
            }
            if (majorVal !== 'all') {
                return isCategoryMatch(majorVal, pCat);
            }
            return true;
        });
    }

    if (filtered.length > 0) {
        targetSelect.innerHTML = filtered.map(p => {
            let displayCategory = p.category;
            for (const mKey in SITE_CATEGORIES) {
                const major = SITE_CATEGORIES[mKey];
                if (!major || !major.middles) continue;

                for (const midKey in major.middles) {
                    const middle = major.middles[midKey];
                    if (!middle || !Array.isArray(middle.subs)) continue;

                    const sub = middle.subs.find(s => s.id === p.category);
                    if (sub) {
                        displayCategory = `${major.label} > ${middle.label} > ${sub.label}`;
                        break;
                    }
                }
                if (displayCategory !== p.category) break;
            }
            if (p.category === 'best_product') displayCategory = '★ 베스트 상품';

            return `<option value="${p.id}">${cleanHTMLAttr(p.name)} [${displayCategory}]</option>`;
        }).join('');
        if (document.getElementById('tab-page-manage').classList.contains('active')) {
            targetSelect.dispatchEvent(new Event('change'));
        }
    } else {
        targetSelect.innerHTML = '<option value="">조건에 맞는 제품이 없습니다.</option>';
    }
}

function old_updateProductRelatedUI(products) {
    const targetSelect = document.getElementById('targetPageId');
    if (targetSelect) {
        if (products.length > 0) {
            targetSelect.innerHTML = products.map(p => 
                `<option value="${p.id}">${cleanHTMLAttr(p.name)} (${p.category})</option>`
            ).join('');
            
            // 만약 '상세페이지 관리' 탭이 활성화되어 있다면 즉시 이벤트 발생시켜 데이터 로드
            if(document.getElementById('tab-page-manage').classList.contains('active')) {
                const event = new Event('change');
                targetSelect.dispatchEvent(event);
            }
        } else {
            targetSelect.innerHTML = '<option value="">등록된 제품이 없습니다. 먼저 제품을 등록하세요.</option>';
        }
    }

    const displayCheckboxGrid = document.getElementById('productCheckboxGrid');
    if (displayCheckboxGrid) {
        if (products.length > 0) {
            displayCheckboxGrid.innerHTML = products.map(p => {
                const cleanName = cleanHTMLAttr(p.name);
                return `
                <label style="display:flex; align-items:center; gap:8px; padding:10px; background:#fff; border:1px solid #ddd; border-radius:4px; cursor:pointer; transition:background 0.2s;">
                    <input type="checkbox" class="display-item-cb" value="${p.id}" style="transform:scale(1.3); margin-right:5px;">
                    <div style="font-size:0.95rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${cleanName}">
                        <span style="color:#2980b9; font-size:0.75rem; font-weight:bold;">[${p.category}]</span><br>
                        ${p.name}
                    </div>
                </label>
                `;
            }).join('');
            
            // 카테고리 전시 관리 탭이 활성화된 상태라면 체크박스 상태 갱신
            if(document.getElementById('tab-category-display').classList.contains('active')) {
                const secSelect = document.getElementById('targetDisplaySection');
                if(secSelect) secSelect.dispatchEvent(new Event('change'));
            }
        } else {
            displayCheckboxGrid.innerHTML = '<div style="color:#999;">등록된 제품이 없습니다.</div>';
        }
    }
}

// 제품 재고 엑셀 다운로드 함수
function downloadProductExcel() {
    if (globalProducts.length === 0) {
        alert('다운로드할 제품 데이터가 없습니다.');
        return;
    }

    // 엑셀에 들어갈 데이터 정리
    const data = globalProducts.map(p => {
        const origPrice = parseOriginalPrice(p);
        const priceNum = Number(String(p.price).replace(/[^0-9]/g, '')) || 0;
        const origNum = Number(String(origPrice).replace(/[^0-9]/g, '')) || 0;
        let discountStr = '-';
        if (origNum > priceNum && priceNum > 0) {
            discountStr = Math.round(((origNum - priceNum) / origNum) * 100) + '%';
        }
        return {
            '제품ID': p.id,
            '제품명': p.name,
            '카테고리': p.category,
            '정가(원래가격)': origNum ? origNum.toLocaleString('ko-KR') + '원' : '-',
            '할인율': discountStr,
            '판매가격': p.price,
            '현재고량': (p.stock || 0) + '개',
            '등록일시': new Date(p.created_at).toLocaleString('ko-KR')
        };
    });

    // SheetJS를 사용하여 엑셀 생성
    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "재고현황");

    // 컬럼 너비 조정
    const wscols = [
        {wch: 20}, // ID
        {wch: 35}, // 제품명
        {wch: 20}, // 카테고리
        {wch: 15}, // 정가
        {wch: 10}, // 할인율
        {wch: 15}, // 판매가격
        {wch: 10}, // 재고
        {wch: 25}  // 등록일
    ];
    worksheet['!cols'] = wscols;

    // 파일 내보내기
    const dateStr = new Date().toISOString().split('T')[0];
    XLSX.writeFile(workbook, `SG_LIMU_재고현황_${dateStr}.xlsx`);
}

// 이벤트 리스너 등록
if(downloadProductExcelBtn) {
    downloadProductExcelBtn.addEventListener('click', downloadProductExcel);
}

// 색상 입력 필드 동적 생성 함수
function createColorRow(val = '') {
    const container = document.getElementById('colorContainer');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'color-row';
    div.style.cssText = "display:flex; align-items:center; gap:5px; background:#fff; padding:5px 10px; border:1px solid #ddd; border-radius:20px;";
    
    // 명칭:금액 분리 파싱
    const parts = val.split(':');
    const name = parts[0] || '';
    const price = parts[1] || '0';

    div.innerHTML = `
        <input type="text" value="${name}" placeholder="색상명" style="border:none; outline:none; font-size:0.9rem; width:80px;">
        <span style="color:#eee">|</span>
        <input type="text" value="${formatPriceInput(price)}" placeholder="추가금" style="border:none; outline:none; font-size:0.9rem; width:60px;" oninput="this.value = this.value.replace(/[^0-9]/g, '').replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',')">
        <i class="fa-solid fa-xmark" style="cursor:pointer; color:#999; font-size:0.8rem;" onclick="this.parentElement.remove()"></i>
    `;
    container.appendChild(div);
}

// 색상 추가 버튼 이벤트 리스너
const addColorBtn = document.getElementById('addColorBtn');
if (addColorBtn) {
    addColorBtn.addEventListener('click', () => createColorRow(''));
}

// 사이즈 입력 필드 동적 생성 함수
function createSizeRow(val = '') {
    const container = document.getElementById('sizeContainer');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'size-row';
    div.style.cssText = "display:flex; align-items:center; gap:5px; background:#fff; padding:5px 10px; border:1px solid #ddd; border-radius:20px;";
    
    // 명칭:금액 분리 파싱
    const parts = val.split(':');
    const name = parts[0] || '';
    const price = parts[1] || '0';

    div.innerHTML = `
        <input type="text" value="${name}" placeholder="사이즈명" style="border:none; outline:none; font-size:0.9rem; width:80px;">
        <span style="color:#eee">|</span>
        <input type="text" value="${formatPriceInput(price)}" placeholder="추가금" style="border:none; outline:none; font-size:0.9rem; width:60px;" oninput="this.value = this.value.replace(/[^0-9]/g, '').replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',')">
        <i class="fa-solid fa-xmark" style="cursor:pointer; color:#999; font-size:0.8rem;" onclick="this.parentElement.remove()"></i>
    `;
    container.appendChild(div);
}

// 사이즈 추가 버튼 이벤트 리스너
const addSizeBtn = document.getElementById('addSizeBtn');
if (addSizeBtn) {
    addSizeBtn.addEventListener('click', () => createSizeRow(''));
}

// 모달 및 제품 CRUD 로직은 그대로 복원
function openModal(isEdit = false) {
    updateProductModalDropdown(); // 드롭다운 갱신
    if (!isEdit) {
        modalTitle.textContent = '새 제품 등록';
        productIdInput.value = ''; productNameInput.value = ''; productPriceInput.value = '전화문의';
        if (productOriginalPriceInput) productOriginalPriceInput.value = '';
        if (productDiscountPreview) { productDiscountPreview.style.display = 'none'; productDiscountPreview.innerHTML = ''; }
        if (productNameSize) productNameSize.value = '';
        if (productNameColor) productNameColor.value = '';
        if (productNameColorPicker) productNameColorPicker.value = '#000000';
        productStockInput.value = '0'; productDescInput.value = ''; productImageUrl.value = ''; productImageFile.value = '';
        imagePreview.innerHTML = '<i class="fa-regular fa-image" style="font-size: 2rem; color: #ccc;"></i>';
        const colorContainer = document.getElementById('colorContainer');
        if(colorContainer) colorContainer.innerHTML = ''; // 색상 초기화
        const sizeContainer = document.getElementById('sizeContainer');
        if(sizeContainer) sizeContainer.innerHTML = ''; // 사이즈 초기화
        const shortCommentInput = document.getElementById('productShortComment');
        if(shortCommentInput) shortCommentInput.value = ''; // 한줄 코멘트 초기화
        const keywordsInput = document.getElementById('productKeywords');
        if(keywordsInput) keywordsInput.value = ''; // 키워드 초기화
        if (openInventoryModalBtn) openInventoryModalBtn.style.display = 'none';
        const logSection = document.getElementById('inventoryLogSection');
        if (logSection) logSection.style.display = 'none';
    } else {
        modalTitle.textContent = '제품 정보 수정';
        if (openInventoryModalBtn) openInventoryModalBtn.style.display = 'inline-block';
        const logSection = document.getElementById('inventoryLogSection');
        if (logSection) logSection.style.display = 'block';
    }
    saveMsg.textContent = ''; saveProductBtn.disabled = false; saveProductBtn.textContent = '저장하기';
    modalOverlay.style.display = 'flex';
}
function closeModal() { modalOverlay.style.display = 'none'; }
addProductBtn.addEventListener('click', () => openModal(false));
closeModalBtn.addEventListener('click', closeModal);
cancelModalBtn.addEventListener('click', closeModal);

// 최고관리자 재고 관리 비밀번호 검증 함수
async function verifyInventoryPassword() {
    const userInput = prompt('재고 관리(입/출고)를 위한 최고관리자 비밀번호를 입력해주세요:');
    if (userInput === null) return false; // 취소 누름

    try {
        // Supabase site_configs 테이블에서 비밀번호 정보 조회
        const { data, error } = await db.from('site_configs').select('value').eq('key', 'admin_inventory_password').single();
        
        let correctPassword = 'kis7090'; // 기본 패스워드 (fallback)
        if (data && data.value && data.value.password) {
            correctPassword = data.value.password;
        }

        if (userInput === correctPassword) {
            return true;
        } else {
            alert('비밀번호가 일치하지 않습니다.');
            return false;
        }
    } catch (e) {
        console.error('Password verification error, falling back to default:', e);
        // 통신 문제 등이 있을 시 기본 패스워드로 검증 보완
        if (userInput === 'kis7090') {
            return true;
        }
        alert('비밀번호 검증 중 오류가 발생했습니다.');
        return false;
    }
}

// 재고 모달 로직
if (openInventoryModalBtn) {
    openInventoryModalBtn.addEventListener('click', async () => {
        if (!productIdInput.value) return;

        // 최고관리자 비밀번호 확인 추가
        const isVerified = await verifyInventoryPassword();
        if (!isVerified) return;

        inventoryCurrentStockInput.value = productStockInput.value || 0;
        inventoryChangeAmountInput.value = '';
        
        // 로그인한 관리자 성함 자동 채우기 및 읽기전용 처리
        const adminName = (loggedInUser && loggedInUser.full_name) 
            ? loggedInUser.full_name 
            : ((loggedInUser && loggedInUser.email) ? loggedInUser.email.split('@')[0] : '관리자');

        inventoryManagerNameInput.value = adminName;
        inventoryManagerNameInput.readOnly = true;
        inventoryManagerNameInput.style.backgroundColor = '#f1f3f5';
        
        inventoryReasonInput.value = '';
        if (inventoryFileInput) inventoryFileInput.value = '';
        saveInventoryMsg.textContent = '';
        inventoryModal.style.display = 'flex';
    });
}
if (closeInventoryModalBtn) closeInventoryModalBtn.addEventListener('click', () => inventoryModal.style.display = 'none');
if (cancelInventoryModalBtn) cancelInventoryModalBtn.addEventListener('click', () => inventoryModal.style.display = 'none');

if (saveInventoryBtn) {
    saveInventoryBtn.addEventListener('click', async () => {
        const changeAmount = parseInt(inventoryChangeAmountInput.value);
        const managerName = inventoryManagerNameInput.value.trim();
        const prodName = productNameInput ? productNameInput.value.trim() : '알 수 없는 상품';
        const pid = productIdInput.value;

        if (!pid) return;
        if (isNaN(changeAmount) || changeAmount === 0) {
            saveInventoryMsg.textContent = '증감 수량을 올바르게 입력해주세요.'; return;
        }
        if (!managerName) {
            saveInventoryMsg.textContent = '담당자 성함을 반드시 기입해야 합니다.'; return;
        }
        if (!inventoryReasonInput.value.trim()) {
            saveInventoryMsg.textContent = '변동 사유를 기입해주세요.'; return;
        }

        saveInventoryBtn.textContent = '저장 중...';
        saveInventoryBtn.disabled = true;

        let uploadedFileUrl = '';
        const file = inventoryFileInput && inventoryFileInput.files[0];
        if (file) {
            saveInventoryBtn.textContent = '파일 업로드 중...';
            const ext = file.name.split('.').pop();
            const filePath = `log-files/${pid}_${Date.now()}.${ext}`;
            
            const { error: uploadError } = await db.storage.from('product-images').upload(filePath, file);
            if (uploadError) {
                saveInventoryMsg.textContent = '파일 업로드 실패: ' + uploadError.message;
                saveInventoryBtn.textContent = '기록 저장하기';
                saveInventoryBtn.disabled = false;
                return;
            }
            
            const { data: { publicUrl } } = db.storage.from('product-images').getPublicUrl(filePath);
            uploadedFileUrl = publicUrl;
        }

        let reasonStr = `[${prodName}] ${inventoryReasonInput.value.trim()}`;
        if (uploadedFileUrl) {
            reasonStr += `||파일:${uploadedFileUrl}`;
        }

        const { error } = await db.from('inventory_logs').insert([{
            product_id: pid,
            change_amount: changeAmount,
            reason: reasonStr,
            manager_name: managerName
        }]);

        saveInventoryBtn.textContent = '기록 저장하기';
        saveInventoryBtn.disabled = false;

        if (error) {
            saveInventoryMsg.textContent = '오류 발생: ' + error.message;
        } else {
            inventoryModal.style.display = 'none';
            const oldStock = parseInt(productStockInput.value) || 0;
            productStockInput.value = oldStock + changeAmount;
            fetchProducts();
            if (typeof fetchInventoryLogs === 'function') {
                fetchInventoryLogs(pid);
            }
            alert('재고 변동 내역이 성공적으로 기록되었습니다.');
        }
    });
}

async function fetchInventoryLogs(productId) {
    const logTableBody = document.getElementById('inventoryLogTableBody');
    if (!logTableBody) return;

    logTableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 15px; color: #999;">기록을 불러오는 중...</td></tr>';

    const { data: logs, error } = await db
        .from('inventory_logs')
        .select('*')
        .eq('product_id', productId)
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Error fetching inventory logs:', error);
        logTableBody.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 15px; color: red;">오류: ${error.message}</td></tr>`;
        return;
    }

    if (!logs || logs.length === 0) {
        logTableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 15px; color: #999;">입출고 변동 기록이 없습니다.</td></tr>';
        return;
    }

    logTableBody.innerHTML = logs.map(log => {
        const dateStr = new Date(log.created_at).toLocaleString('ko-KR', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        const changeVal = log.change_amount;
        const changeBadge = changeVal > 0 
            ? `<span style="background: #eafaf1; color: #2ecc71; padding: 3px 8px; border-radius: 4px; font-weight: bold;">입고</span>`
            : `<span style="background: #fdf2f2; color: #e74c3c; padding: 3px 8px; border-radius: 4px; font-weight: bold;">출고</span>`;
        const changeColor = changeVal > 0 ? '#2ecc71' : '#e74c3c';
        const changeText = changeVal > 0 ? `+${changeVal}` : `${changeVal}`;
        
        let displayReason = log.reason || '';
        // Remove bracket prefix like [Product Name] for clean display
        displayReason = displayReason.replace(/^\[.*?\]\s*/, '');

        let fileLinkHtml = '';
        if (displayReason.includes('||파일:')) {
            const parts = displayReason.split('||파일:');
            displayReason = parts[0];
            const fileUrl = parts[1];
            fileLinkHtml = `<a href="${fileUrl}" target="_blank" style="color: #2980b9; margin-left: 8px; font-size: 0.95rem;" title="첨부파일 보기"><i class="fa-solid fa-paperclip"></i></a>`;
        }

        return `
            <tr style="border-bottom: 1px solid #f0f0f0;">
                <td style="padding: 10px; color: #666; white-space: nowrap;">${dateStr}</td>
                <td style="padding: 10px;">${changeBadge}</td>
                <td style="padding: 10px; font-weight: bold; color: ${changeColor};">${changeText}개</td>
                <td style="padding: 10px; color: #444;">${log.manager_name || '-'}</td>
                <td style="padding: 10px; color: #555;" title="${displayReason}">${displayReason}${fileLinkHtml}</td>
            </tr>
        `;
    }).join('');
}

let globalInventoryLogs = [];

async function fetchAllInventoryLogs() {
    const tBody = document.getElementById('globalLogTableBody');
    if (!tBody) return;

    tBody.innerHTML = '<tr><td colspan="6" class="empty-state">로그 데이터를 불러오는 중입니다...</td></tr>';

    const { data: logs, error } = await db
        .from('inventory_logs')
        .select('*')
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Error fetching global inventory logs:', error);
        tBody.innerHTML = `<tr><td colspan="6" class="empty-state" style="color:red"><i class="fa-solid fa-triangle-exclamation"></i> 오류: ${error.message}</td></tr>`;
        return;
    }

    const { data: products } = await db.from('products').select('id, name');
    const productMap = {};
    if (products) {
        products.forEach(p => {
            productMap[p.id] = p.name;
        });
    }

    globalInventoryLogs = (logs || []).map(log => {
        let productName = productMap[log.product_id] || '알 수 없는 상품 (삭제됨)';
        let cleanReason = log.reason || '';
        cleanReason = cleanReason.replace(/^\[.*?\]\s*/, '');

        let fileUrl = '';
        if (cleanReason.includes('||파일:')) {
            const parts = cleanReason.split('||파일:');
            cleanReason = parts[0];
            fileUrl = parts[1];
        }

        return {
            ...log,
            product_name: productName,
            clean_reason: cleanReason,
            file_url: fileUrl
        };
    });

    renderGlobalLogTable(globalInventoryLogs);
}

function renderGlobalLogTable(logs) {
    const tBody = document.getElementById('globalLogTableBody');
    if (!tBody) return;

    if (logs.length === 0) {
        tBody.innerHTML = '<tr><td colspan="6" class="empty-state">기록된 입출고 변동 로그가 없습니다.</td></tr>';
        return;
    }

    tBody.innerHTML = logs.map(log => {
        const dateStr = new Date(log.created_at).toLocaleString('ko-KR');
        const changeVal = log.change_amount;
        const changeBadge = changeVal > 0 
            ? `<span style="background: #eafaf1; color: #2ecc71; padding: 3px 8px; border-radius: 4px; font-weight: bold; font-size: 0.8rem;">입고</span>`
            : `<span style="background: #fdf2f2; color: #e74c3c; padding: 3px 8px; border-radius: 4px; font-weight: bold; font-size: 0.8rem;">출고</span>`;
        const changeColor = changeVal > 0 ? '#2ecc71' : '#e74c3c';
        const changeText = changeVal > 0 ? `+${changeVal}` : `${changeVal}`;

        const fileLinkHtml = log.file_url 
            ? `<a href="${log.file_url}" target="_blank" style="color: #2980b9; margin-left: 8px; font-size: 0.95rem;" title="첨부파일 보기"><i class="fa-solid fa-paperclip"></i></a>` 
            : '';

        return `
            <tr>
                <td style="color: #666; font-size: 0.9rem; white-space: nowrap;">${dateStr}</td>
                <td style="font-weight: 600; color: var(--admin-sidebar);">${log.product_name}</td>
                <td>${changeBadge}</td>
                <td style="font-weight: bold; color: ${changeColor};">${changeText}개</td>
                <td>${log.manager_name || '-'}</td>
                <td style="color: #555;">${log.clean_reason}${fileLinkHtml}</td>
            </tr>
        `;
    }).join('');
}

document.addEventListener('DOMContentLoaded', () => {
    const logSearchInput = document.getElementById('logSearchInput');
    if (logSearchInput) {
        logSearchInput.addEventListener('input', () => {
            const query = logSearchInput.value.toLowerCase().trim();
            const filtered = globalInventoryLogs.filter(log => {
                return log.product_name.toLowerCase().includes(query) ||
                       (log.manager_name || '').toLowerCase().includes(query) ||
                       (log.clean_reason || '').toLowerCase().includes(query);
            });
            renderGlobalLogTable(filtered);
        });
    }

    const downloadLogExcelBtn = document.getElementById('downloadLogExcelBtn');
    if (downloadLogExcelBtn) {
        downloadLogExcelBtn.addEventListener('click', () => {
            if (globalInventoryLogs.length === 0) {
                alert('다운로드할 로그 데이터가 없습니다.');
                return;
            }

            const data = globalInventoryLogs.map(log => ({
                '변동일시': new Date(log.created_at).toLocaleString('ko-KR'),
                '제품명': log.product_name,
                '구분': log.change_amount > 0 ? '입고' : '출고',
                '변동수량': log.change_amount + '개',
                '담당자': log.manager_name || '',
                '변동사유': log.clean_reason || ''
            }));

            const worksheet = XLSX.utils.json_to_sheet(data);
            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, "입출고로그");

            const wscols = [
                {wch: 25}, // 일시
                {wch: 35}, // 제품명
                {wch: 10}, // 구분
                {wch: 12}, // 수량
                {wch: 15}, // 담당자
                {wch: 40}  // 사유
            ];
            worksheet['!cols'] = wscols;

            const dateStr = new Date().toISOString().split('T')[0];
            XLSX.writeFile(workbook, `SG_LIMU_입출고로그_${dateStr}.xlsx`);
        });
    }
});

productImageFile.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (e) => { imagePreview.innerHTML = `<img src="${e.target.result}" alt="Preview">`; };
        reader.readAsDataURL(file);
    }
});

// 제품명 색상 선택 동기화
if (productNameColor && productNameColorPicker) {
    productNameColorPicker.addEventListener('input', (e) => {
        productNameColor.value = e.target.value;
    });
    productNameColor.addEventListener('input', (e) => {
        if (e.target.value.startsWith('#') && e.target.value.length === 7) {
            productNameColorPicker.value = e.target.value;
        }
    });
}

saveProductBtn.addEventListener('click', async () => {
    const shortCommentInput = document.getElementById('productShortComment');
    const styledName = buildStyledName(productNameInput.value.trim(), productNameSize.value, productNameColor.value.trim());
    const payload = {
        name: styledName, category: productCategoryInput.value,
        price: productPriceInput.value.trim().replace(/,/g, ''), 
        description: productDescInput.value.trim(), image_url: productImageUrl.value,
        short_comment: shortCommentInput ? shortCommentInput.value.trim() : '',
        colors: Array.from(document.querySelectorAll('#colorContainer .color-row')).map(row => {
            const inps = row.querySelectorAll('input');
            const name = inps[0].value.trim();
            const price = inps[1].value.trim().replace(/,/g, '') || '0';
            return name ? `${name}:${price}` : null;
        }).filter(v => v).join(','),
        sizes: Array.from(document.querySelectorAll('#sizeContainer .size-row')).map(row => {
            const inps = row.querySelectorAll('input');
            const name = inps[0].value.trim();
            const price = inps[1].value.trim().replace(/,/g, '') || '0';
            return name ? `${name}:${price}` : null;
        }).filter(v => v).join(',')
    };
    if (!payload.name) { saveMsg.textContent = '제품명은 필수입니다!'; return; }
    if (!payload.category) { saveMsg.textContent = '카테고리 구분은 필수입니다!'; return; }

    saveProductBtn.disabled = true; saveProductBtn.textContent = '저장 중...';
    const file = productImageFile.files[0];

    // 스토리지 업로드 (비율 및 크기별 고화질 최적화 처리)
    if (file) {
        try {
            const publicUrl = await processAndUploadImage(file, 'product-images', 'products');
            payload.image_url = publicUrl;
        } catch (uploadErr) {
            saveMsg.textContent = '업로드 오류: ' + uploadErr.message;
            saveProductBtn.disabled = false;
            saveProductBtn.textContent = '저장하기';
            return;
        }
    }

    let id = productIdInput.value;
    
    // 검색 키워드 값 읽기
    const keywordsInput = document.getElementById('productKeywords');
    const keywordsVal = keywordsInput ? keywordsInput.value.trim() : '';

    // 정가(원래가격) 값 읽기
    const origPriceVal = productOriginalPriceInput ? productOriginalPriceInput.value.trim().replace(/,/g, '') : '';

    // [신규] colors/sizes/keywords/original_price 정보를 description 끝부분에 [[C:...]] [[S:...]] [[K:...]] [[OP:...]] 형식의 태그로 결합
    const finalDescription = `${payload.description}\n\n[[C:${payload.colors}]]\n[[S:${payload.sizes}]]\n[[K:${keywordsVal}]]\n[[OP:${origPriceVal}]]`;
    
    // ── 저장 전략: 3단계 분리 ──────────────────────────────────────
    // 1단계: 반드시 저장해야 하는 핵심 필드 (short_comment 포함)
    const corePayload = {
        name: payload.name,
        category: payload.category,
        price: payload.price,
        description: finalDescription,
        image_url: payload.image_url,
        short_comment: payload.short_comment || ''
    };

    let error = null;
    if (id) {
        // 2단계: colors/sizes/keywords 포함해서 먼저 시도
        const { error: updateError } = await db.from('products').update({ ...corePayload, colors: payload.colors, sizes: payload.sizes, keywords: keywordsVal }).eq('id', id);
        if (updateError && (updateError.message.includes('colors') || updateError.message.includes('sizes') || updateError.message.includes('keywords'))) {
            // colors/sizes 컬럼이 없으면 핵심 필드만 저장
            console.warn('[폴백] colors/sizes 컬럼 없음 → 핵심 필드만 저장');
            const { error: fallbackError } = await db.from('products').update(corePayload).eq('id', id);
            error = fallbackError;
        } else {
            error = updateError;
        }
    } else {
        // 2단계: colors/sizes/keywords 포함해서 먼저 시도
        const { data, error: insertError } = await db.from('products').insert([{ ...corePayload, colors: payload.colors, sizes: payload.sizes, keywords: keywordsVal }]).select('id').single();
        if (insertError && (insertError.message.includes('colors') || insertError.message.includes('sizes') || insertError.message.includes('keywords'))) {
            // colors/sizes 컬럼이 없으면 핵심 필드만 저장
            console.warn('[폴백] colors/sizes 컬럼 없음 → 핵심 필드만 저장');
            const { data: fallbackData, error: fallbackError } = await db.from('products').insert([corePayload]).select('id').single();
            error = fallbackError;
            if (fallbackData) {
                id = fallbackData.id;
            }
        } else {
            error = insertError;
            if (data) {
                id = data.id;
            }
        }

        // 신규 등록 시 해당 카테고리 전시에 자동 등록
        if (id && !error) {
            let configKey = null;
            for (const mKey in SITE_CATEGORIES) {
                const major = SITE_CATEGORIES[mKey];
                if (!major || !major.middles) continue;
                for (const midKey in major.middles) {
                    const middle = major.middles[midKey];
                    if (!middle || !Array.isArray(middle.subs)) continue;
                    if (middle.subs.some(s => s.id === payload.category)) {
                        configKey = `display_${midKey}-${payload.category}`;
                        break;
                    }
                }
                if (configKey) break;
            }
            if (payload.category === 'best_product') configKey = 'display_best_product';

            if (configKey) {
                if (!globalDisplayConfigs[configKey]) globalDisplayConfigs[configKey] = [];
                if (!globalDisplayConfigs[configKey].includes(id)) {
                    globalDisplayConfigs[configKey].push(id);
                    await db.from('site_configs').upsert({ key: configKey, value: globalDisplayConfigs[configKey] });
                }
            }
        }
    }

    if (error) {
        console.error('[저장 실패 상세]', error);
        saveMsg.textContent = '저장 실패: ' + error.message;
        saveMsg.style.color = 'red';
    } else {
        console.log('[저장 성공] short_comment:', payload.short_comment);
        saveMsg.textContent = '✅ 저장 완료!';
        saveMsg.style.color = 'green';
        // [수정] 제품 카테고리가 변경되었을 수 있으므로 다른 카테고리의 전시 설정에서 제거
        if (productIdInput.value) { // 수정 모드일 때만 카테고리 변경 감지하여 이전 카테고리 제거
            let configKey = null;
            for (const mKey in SITE_CATEGORIES) {
                const major = SITE_CATEGORIES[mKey];
                if (!major || !major.middles) continue;
                for (const midKey in major.middles) {
                    const middle = major.middles[midKey];
                    if (!middle || !Array.isArray(middle.subs)) continue;
                    if (middle.subs.some(s => s.id === payload.category)) {
                        configKey = `display_${midKey}-${payload.category}`;
                        break;
                    }
                }
                if (configKey) break;
            }
            if (payload.category === 'best_product') configKey = 'display_best_product';

            let wasDisplayedAnywhere = false;
            const upsertPromises = [];
            
            for (const key in globalDisplayConfigs) {
                if (globalDisplayConfigs[key].includes(id)) {
                    if (key !== configKey) {
                        globalDisplayConfigs[key] = globalDisplayConfigs[key].filter(pid => pid !== id);
                        upsertPromises.push(db.from('site_configs').upsert({ key: key, value: globalDisplayConfigs[key] }));
                        wasDisplayedAnywhere = true;
                    } else {
                        wasDisplayedAnywhere = true;
                    }
                }
            }
            
            // 기존에 전시 중이었다면, 새 카테고리에도 자동으로 전시 상태 유지
            if (wasDisplayedAnywhere && configKey) {
                if (!globalDisplayConfigs[configKey]) globalDisplayConfigs[configKey] = [];
                if (!globalDisplayConfigs[configKey].includes(id)) {
                    globalDisplayConfigs[configKey].push(id);
                    upsertPromises.push(db.from('site_configs').upsert({ key: configKey, value: globalDisplayConfigs[configKey] }));
                }
            }
            
            if (upsertPromises.length > 0) {
                await Promise.all(upsertPromises);
            }
        }
        
        setTimeout(() => { closeModal(); fetchProducts(); }, 600);
    }
    
    saveProductBtn.disabled = false;
    saveProductBtn.textContent = '저장하기';
});

window.editProduct = async (id) => {
    const { data: p, error } = await db.from('products').select('*').eq('id', id).single();
    if (error) { alert("데이터 불러오기 실패"); return; }
    openModal(true);
    if (typeof fetchInventoryLogs === 'function') {
        fetchInventoryLogs(id);
    }
    productIdInput.value = p.id;
    const parsed = parseStyledName(p.name || '');
    productNameInput.value = parsed.text;
    if (productNameSize) productNameSize.value = parsed.size || '';
    if (productNameColor) productNameColor.value = parsed.color || '';
    if (productNameColorPicker) {
        if (parsed.color && parsed.color.startsWith('#')) {
            productNameColorPicker.value = parsed.color;
        } else {
            productNameColorPicker.value = '#000000';
        }
    }
    productCategoryInput.value = p.category;
    productPriceInput.value = formatPriceInput(p.price);
    
    // 원래 가격(정가) 로드 및 할인 미리보기 갱신
    const origPrice = parseOriginalPrice(p);
    if (productOriginalPriceInput) {
        productOriginalPriceInput.value = formatPriceInput(origPrice);
    }
    updateAdminDiscountPreview();

    productStockInput.value = p.stock; 
    
    // 상세 설명 로드 시 색상/사이즈/키워드/원래가격 태그 제거 처리 (개행문자 포함)
    productDescInput.value = (p.description || '')
        .replace(/\[\[C:[\s\S]*?\]\]/g, '')
        .replace(/\[\[S:[\s\S]*?\]\]/g, '')
        .replace(/\[\[K:[\s\S]*?\]\]/g, '')
        .replace(/\[\[OP:[\s\S]*?\]\]/g, '')
        .trim();
    
    // 한줄 코멘트 로드
    const shortCommentInput = document.getElementById('productShortComment');
    if (shortCommentInput) shortCommentInput.value = p.short_comment || '';
    
    // 검색 키워드 로드
    const keywordsInput = document.getElementById('productKeywords');
    if (keywordsInput) {
        let keywordData = p.keywords;
        if (!keywordData && p.description) {
            const match = p.description.match(/\[\[K:([\s\S]*?)\]\]/);
            if (match) keywordData = match[1];
        }
        keywordsInput.value = keywordData || '';
    }
    
    productImageUrl.value = p.image_url || '';
    imagePreview.innerHTML = p.image_url ? `<img src="${p.image_url}">` : '<i class="fa-regular fa-image" style="font-size: 2rem; color: #ccc;"></i>';
    
    // 색상/사이즈 데이터 로드 (컬럼 우선, 없으면 description에서 파싱)
    const colorContainer = document.getElementById('colorContainer');
    const sizeContainer = document.getElementById('sizeContainer');

    if(colorContainer) {
        colorContainer.innerHTML = '';
        let colorData = p.colors;
        if(!colorData && p.description) {
            const match = p.description.match(/\[\[C:([\s\S]*?)\]\]/);
            if(match) colorData = match[1];
        }
        if(colorData) {
            colorData.split(',').forEach(c => createColorRow(c.trim()));
        }
    }

    if(sizeContainer) {
        sizeContainer.innerHTML = '';
        let sizeData = p.sizes;
        if(!sizeData && p.description) {
            const match = p.description.match(/\[\[S:([\s\S]*?)\]\]/);
            if(match) sizeData = match[1];
        }
        if(sizeData) {
            sizeData.split(',').forEach(s => createSizeRow(s.trim()));
        }
    }
};

window.deleteProduct = async (id, name) => {
    if(confirm(`"${name}" 제품을 영구 삭제하시겠습니까?`)) {
        const { error } = await db.from('products').delete().eq('id', id);
        if (error) {
            alert('삭제 실패: ' + error.message);
        } else {
            const upsertPromises = [];
            // 전시 설정에서도 삭제
            for (const key in globalDisplayConfigs) {
                if (globalDisplayConfigs[key].includes(id)) {
                    globalDisplayConfigs[key] = globalDisplayConfigs[key].filter(pid => pid !== id);
                    upsertPromises.push(db.from('site_configs').upsert({ key: key, value: globalDisplayConfigs[key] }));
                }
            }
            if (upsertPromises.length > 0) {
                await Promise.all(upsertPromises);
            }
            fetchProducts();
        }
    }
};

// ==========================================
// 4. [신규] 주문 통계 데이터 로드 및 분석 차트
// ==========================================
let globalOrdersRaw = [];
let currentStatsDateRange = { days: 'all', start: null, end: null };

let orderChartInstance = null;
let revenueChartInstance = null;
let productStatChartInstance = null;
let statusRatioChartInstance = null;

// 필터 버튼 이벤트 설정
document.addEventListener('DOMContentLoaded', () => {
    const presetBtns = document.querySelectorAll('.date-preset-btn');
    presetBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            presetBtns.forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            currentStatsDateRange.days = e.target.dataset.days;
            // Clear custom dates if preset is used
            const sd = document.getElementById('statsStartDate');
            const ed = document.getElementById('statsEndDate');
            if(sd) sd.value = '';
            if(ed) ed.value = '';
            applyStatsFilter();
        });
    });

    const applyBtn = document.getElementById('applyStatsFilterBtn');
    if (applyBtn) {
        applyBtn.addEventListener('click', () => {
            const startVal = document.getElementById('statsStartDate').value;
            const endVal = document.getElementById('statsEndDate').value;
            if (startVal || endVal) {
                currentStatsDateRange.days = 'custom';
                presetBtns.forEach(b => b.classList.remove('active'));
                currentStatsDateRange.start = startVal ? new Date(startVal) : null;
                currentStatsDateRange.end = endVal ? new Date(endVal) : null;
                if (currentStatsDateRange.end) {
                    currentStatsDateRange.end.setHours(23,59,59,999);
                }
            }
            applyStatsFilter();
        });
    }

    const typeSelect = document.getElementById('productStatType');
    if (typeSelect) {
        typeSelect.addEventListener('change', () => {
            if (globalOrders) renderProductStats(globalOrders);
        });
    }

    const downloadProdBtn = document.getElementById('downloadProductStatsExcelBtn');
    if (downloadProdBtn) {
        downloadProdBtn.addEventListener('click', downloadProductStatsExcel);
    }
});

async function fetchOrders() {
    const tableBody = document.getElementById('orderTableBody');
    if(!tableBody) return;

    tableBody.innerHTML = '<tr><td colspan="8" class="empty-state">분석 데이터를 불러오는 중입니다...</td></tr>';
    
    // orders 테이블에서 가져오기
    const { data: orders, error } = await db.from('orders').select('*').order('created_at', { ascending: false });

    if (error) {
        console.warn('Orders Table 에러:', error.message);
        tableBody.innerHTML = `<tr><td colspan="8" class="empty-state" style="color:var(--danger)">
            <i class="fa-solid fa-triangle-exclamation" style="font-size:2rem;margin-bottom:10px;"></i><br>
            <b>'orders'</b> 테이블을 불러올 수 없습니다. (${error.message})<br>
            <div style="font-size:0.8rem; background:#f9f9f9; padding:10px; margin-top:10px; text-align:left; border-radius:4px;">
                SQL Editor에서 다음을 실행하세요:<br>
                <code>CREATE TABLE orders (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), customer_name text, product_name text, total_price int, status text, created_at timestamp with time zone DEFAULT now());</code>
            </div>
        </td></tr>`;
        return;
    }

    globalOrdersRaw = orders || [];
    applyStatsFilter();
}

function applyStatsFilter() {
    let filtered = [...globalOrdersRaw];
    let start = null;
    let end = null;
    
    if (currentStatsDateRange.days === 'custom') {
        start = currentStatsDateRange.start;
        end = currentStatsDateRange.end;
    } else if (currentStatsDateRange.days !== 'all') {
        const days = parseInt(currentStatsDateRange.days);
        end = new Date();
        end.setHours(23,59,59,999);
        start = new Date();
        start.setHours(0,0,0,0);
        start.setDate(start.getDate() - days);
    }

    if (start) filtered = filtered.filter(o => new Date(o.created_at) >= start);
    if (end) filtered = filtered.filter(o => new Date(o.created_at) <= end);

    globalOrders = filtered; // 엑셀 다운로드용 및 차트용 전역변수
    renderOrdersDashboard(filtered, start, end);
}

function renderOrdersDashboard(orders, filterStart, filterEnd) {
    const tableBody = document.getElementById('orderTableBody');
    if (!tableBody) return;

    tableBody.innerHTML = '';
    
    let totalRevenue = 0;
    let pendingCount = 0;

    if (!orders || orders.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="8" class="empty-state">해당 기간의 주문 내역이 없습니다.</td></tr>';
        
        if(document.getElementById('totalOrderCount')) document.getElementById('totalOrderCount').textContent = "0건";
        if(document.getElementById('totalOrderRevenue')) document.getElementById('totalOrderRevenue').textContent = "0원";
        if(document.getElementById('pendingOrderCount')) document.getElementById('pendingOrderCount').textContent = "0건";
        
        renderAnalysisCharts([], null, null);
        renderProductStats([]);
        renderStatusRatio([]);
        return;
    }

    orders.forEach(o => {
        const tr = document.createElement('tr');
        const createdAt = o.created_at ? new Date(o.created_at) : new Date();
        const dateStr = createdAt.toLocaleString('ko-KR');
        
        const status = o.status || 'pending';
        const statusStr = status === 'pending' ? '<span style="color:var(--danger);font-weight:bold;">배송준비</span>' : 
                          status === 'shipped' ? '<span style="color:#3498db;font-weight:bold;">배송진행</span>' : 
                          '<span style="color:var(--success);font-weight:bold;">완료됨</span>';

        const rawPrice = Number(o.total_price) || 0;
        const displayId = o.id ? o.id.toString().substring(0,8).toUpperCase() : 'N/A';

        tr.innerHTML = `
            <td>#${displayId}</td>
            <td style="font-weight:600;">${o.customer_name ? o.customer_name.split('||')[0] : '익명'}</td>
            <td>${o.product_name || '정보없음'}</td>
            <td>${o.quantity || 1}개</td>
            <td style="font-weight:600;">${rawPrice.toLocaleString()}원</td>
            <td>${statusStr}</td>
            <td style="font-size:0.9rem; color:#666;">${dateStr}</td>
            <td><button class="action-btn" title="주문 관리" onclick="goToHomepageOrder('${o.id}')"><i class="fa-solid fa-pen"></i></button></td>
        `;
        tableBody.appendChild(tr);

        totalRevenue += rawPrice;
        if(status === 'pending') pendingCount++;
    });

    if(document.getElementById('totalOrderCount')) document.getElementById('totalOrderCount').textContent = orders.length + "건";
    if(document.getElementById('totalOrderRevenue')) document.getElementById('totalOrderRevenue').textContent = totalRevenue.toLocaleString() + "원";
    if(document.getElementById('pendingOrderCount')) document.getElementById('pendingOrderCount').textContent = pendingCount + "건";

    renderAnalysisCharts(orders, filterStart, filterEnd);
    renderProductStats(orders);
    renderStatusRatio(orders);
}

function renderAnalysisCharts(orders, start, end) {
    const orderCanvas = document.getElementById('orderChart');
    const revenueCanvas = document.getElementById('revenueChart');
    if(!orderCanvas || !revenueCanvas) return;
    
    // 차트 제목 업데이트
    let titlePrefix = "기간별";
    if (currentStatsDateRange.days === '0') titlePrefix = "오늘(시간별)";
    else if (currentStatsDateRange.days === '7') titlePrefix = "최근 7일";
    else if (currentStatsDateRange.days === '30') titlePrefix = "최근 1개월";
    else if (currentStatsDateRange.days === '180') titlePrefix = "최근 6개월(월별)";
    else if (currentStatsDateRange.days === '365') titlePrefix = "최근 1년(월별)";
    else if (currentStatsDateRange.days === 'all') titlePrefix = "전체 기간(연/월별)";
    
    if(document.getElementById('orderChartTitle')) document.getElementById('orderChartTitle').innerHTML = `<i class="fa-solid fa-chart-column"></i> ${titlePrefix} 주문 건수 추이`;
    if(document.getElementById('revenueChartTitle')) document.getElementById('revenueChartTitle').innerHTML = `<i class="fa-solid fa-chart-line"></i> ${titlePrefix} 매출액 추이`;

    // 날짜 그룹핑 판별
    let diffDays = 30; 
    let maxDate = new Date();
    let minDate = new Date();
    
    if (start && end) {
        minDate = start; maxDate = end;
        diffDays = (end - start) / (1000 * 60 * 60 * 24);
    } else if (orders.length > 0) {
        const dates = orders.map(o => new Date(o.created_at).getTime());
        minDate = new Date(Math.min(...dates));
        maxDate = new Date(Math.max(...dates));
        diffDays = (maxDate - minDate) / (1000 * 60 * 60 * 24);
    }

    let groupBy = 'day';
    if (diffDays > 365 * 2) groupBy = 'year';
    else if (diffDays > 90) groupBy = 'month';
    if (currentStatsDateRange.days === '0') groupBy = 'hour'; // 오늘은 시간별
    
    // 라벨 및 데이터 초기화 로직
    const labels = [];
    const countData = [];
    const revenueData = [];
    
    const aggregated = {};

    orders.forEach(o => {
        if(!o.created_at) return;
        const d = new Date(o.created_at);
        let key = '';
        
        if (groupBy === 'hour') {
            key = `${d.getHours()}시`;
        } else if (groupBy === 'year') {
            key = `${d.getFullYear()}년`;
        } else if (groupBy === 'month') {
            key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2, '0')}`;
        } else {
            key = `${d.getMonth()+1}/${d.getDate()}`;
        }
        
        if (!aggregated[key]) aggregated[key] = { count: 0, rev: 0, dateObj: d };
        aggregated[key].count++;
        aggregated[key].rev += Number(o.total_price) || 0;
    });

    // 라벨 정렬
    const sortedKeys = Object.keys(aggregated).sort((a,b) => aggregated[a].dateObj - aggregated[b].dateObj);
    sortedKeys.forEach(k => {
        labels.push(k);
        countData.push(aggregated[k].count);
        revenueData.push(aggregated[k].rev);
    });

    if (labels.length === 0) {
        labels.push('데이터 없음');
        countData.push(0);
        revenueData.push(0);
    }

    // 1. 주문 건수 차트 (막대)
    if(orderChartInstance) orderChartInstance.destroy();
    orderChartInstance = new Chart(orderCanvas.getContext('2d'), {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: '주문 건수', data: countData,
                backgroundColor: 'rgba(142, 195, 66, 0.8)', borderRadius: 5
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } },
            plugins: { legend: { display: false } }
        }
    });

    // 2. 매출액 추이 차트 (라인)
    if(revenueChartInstance) revenueChartInstance.destroy();
    revenueChartInstance = new Chart(revenueCanvas.getContext('2d'), {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: '매출액 (원)', data: revenueData,
                borderColor: '#3498db', backgroundColor: 'rgba(52, 152, 219, 0.1)',
                fill: true, tension: 0.4, pointRadius: 4, pointBackgroundColor: '#3498db'
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            scales: { y: { beginAtZero: true, ticks: { callback: (v) => v.toLocaleString() + '원' } } },
            plugins: { 
                legend: { display: false },
                tooltip: { callbacks: { label: (c) => c.raw.toLocaleString() + '원' } }
            }
        }
    });
}

function renderProductStats(orders) {
    const statType = document.getElementById('productStatType') ? document.getElementById('productStatType').value : 'quantity';
    
    const prodMap = {};
    orders.forEach(o => {
        const name = o.product_name || '정보없음';
        if (!prodMap[name]) prodMap[name] = { qty: 0, revenue: 0 };
        prodMap[name].qty += (Number(o.quantity) || 1);
        prodMap[name].revenue += (Number(o.total_price) || 0);
    });
    
    const sortedProds = Object.keys(prodMap).map(k => ({ name: k, ...prodMap[k] }))
        .sort((a,b) => statType === 'quantity' ? b.qty - a.qty : b.revenue - a.revenue);
        
    // 테이블 렌더링
    const tBody = document.getElementById('productStatTableBody');
    if (tBody) {
        tBody.innerHTML = '';
        if (sortedProds.length === 0) {
            tBody.innerHTML = '<tr><td colspan="4" class="empty-state">조회된 데이터가 없습니다.</td></tr>';
        } else {
            sortedProds.forEach((p, idx) => {
                tBody.innerHTML += `<tr>
                    <td>${idx+1}</td>
                    <td style="font-weight:bold;">${p.name}</td>
                    <td>${p.qty.toLocaleString()}개</td>
                    <td>${p.revenue.toLocaleString()}원</td>
                </tr>`;
            });
        }
    }

    // Top 5 차트 렌더링
    const top5 = sortedProds.slice(0, 5);
    const canvas = document.getElementById('productStatChart');
    if(!canvas) return;
    if(productStatChartInstance) productStatChartInstance.destroy();
    
    productStatChartInstance = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
            labels: top5.map(p => p.name.length > 15 ? p.name.substring(0,15)+'...' : p.name),
            datasets: [{
                label: statType === 'quantity' ? '판매 수량 (개)' : '매출액 (원)',
                data: top5.map(p => statType === 'quantity' ? p.qty : p.revenue),
                backgroundColor: statType === 'quantity' ? 'rgba(231, 76, 60, 0.8)' : 'rgba(241, 196, 15, 0.8)',
                borderRadius: 5
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            indexAxis: 'y',
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: (c) => c.raw.toLocaleString() + (statType==='quantity'?'개':'원') } }
            }
        }
    });
}

function renderStatusRatio(orders) {
    const counts = { pending: 0, shipped: 0, completed: 0 };
    orders.forEach(o => {
        counts[o.status || 'pending']++;
    });
    
    const canvas = document.getElementById('statusRatioChart');
    if(!canvas) return;
    if(statusRatioChartInstance) statusRatioChartInstance.destroy();
    
    if (orders.length === 0) {
        // 데이터가 없을 경우
        statusRatioChartInstance = new Chart(canvas.getContext('2d'), {
            type: 'doughnut', data: { labels: ['데이터 없음'], datasets: [{ data: [1], backgroundColor: ['#eee'] }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { tooltip: { enabled: false } } }
        });
        return;
    }

    statusRatioChartInstance = new Chart(canvas.getContext('2d'), {
        type: 'doughnut',
        data: {
            labels: ['배송준비', '배송진행', '완료됨'],
            datasets: [{
                data: [counts.pending, counts.shipped, counts.completed],
                backgroundColor: ['#e74c3c', '#3498db', '#2ecc71'],
                borderWidth: 0
            }]
        },
        options: { 
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom' } }
        }
    });
}

function downloadProductStatsExcel() {
    const tBody = document.getElementById('productStatTableBody');
    if (!tBody || tBody.innerText.includes('조회된 데이터가 없습니다')) {
        alert("다운로드할 데이터가 없습니다.");
        return;
    }
    
    const table = document.getElementById('productStatTable');
    const wb = XLSX.utils.table_to_book(table, {sheet: "상품별 통계"});
    
    let fileName = `상품별_통계_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, fileName);
}

// SheetJS를 활용한 엑셀 다운로드 트리거
downloadExcelBtn.addEventListener('click', () => {
    if(globalOrders.length === 0) {
        alert("엑셀로 다운로드할 배송 기록/통계 데이터가 하나도 존재하지 않습니다.");
        return;
    }

    // 엑셀 표로 만들 데이터 가공 (한글 컬럼 적용 - 정규화 컬럼 우선 사용)
    const excelData = globalOrders.map(o => {
        const parts = o.customer_name ? o.customer_name.split('||') : [];
        const buyerName = parts[0] ? parts[0].replace('[전화] ', '') : '익명';
        const org = o.organization || (!String(o.customer_name || '').startsWith('[전화]') ? (parts[2] || '') : '');
        const recipName = o.recipient_name || buyerName;
        const recipPhone = o.recipient_phone || o.customer_phone || '미입력';
        let addr = o.address || '';
        if (!addr && o.customer_name) {
            const m = o.customer_name.match(/\|\|ADDR:([^|]+)/);
            if (m) {
                try { addr = decodeURIComponent(m[1]).replace(/\|\|/g, ' ').trim(); } catch (e) {}
            }
        }
        const rcptTypeRaw = o.receipt_type || ((o.customer_name && o.customer_name.match(/\|\|RCPT_TYPE:([^|]+)/))?.[1] || 'none');
        const rcptStatusRaw = o.receipt_status || ((o.customer_name && o.customer_name.match(/\|\|RCPT_STATUS:([^|]+)/))?.[1] || 'none');
        let rcptNum = o.receipt_biz_number || '';
        if (!rcptNum && o.customer_name) {
            const mNum = o.customer_name.match(/\|\|RCPT_NUM:([^|]+)/);
            if (mNum) { try { rcptNum = decodeURIComponent(mNum[1]); } catch (e) {} }
        }
        const rcptTypeKo = rcptTypeRaw === 'tax_invoice' ? '세금계산서' : (rcptTypeRaw === 'cash_receipt' ? '현금영수증' : '미신청');
        const rcptStatusKo = rcptTypeRaw === 'none' ? '-' : (rcptStatusRaw === 'issued' ? '발행완료' : '발행대기');

        return {
            "접수번호": o.id,
            "주문자명": buyerName,
            "소속 기관/학교": org || '-',
            "주문자 연락처": o.customer_phone || "미입력",
            "수령인": recipName,
            "수령인 연락처": recipPhone,
            "배송지 주소": addr || '-',
            "주문 상품명": o.product_name,
            "구매 수량": o.quantity,
            "총 결제/청구액": o.total_price,
            "증빙서류": rcptTypeKo,
            "증빙번호": rcptNum || '-',
            "증빙상태": rcptStatusKo,
            "처리 상태": o.status === 'pending' ? '결제대기' : (o.status === 'shipped' ? '배송중' : (o.status || '처리완료')),
            "접수 일자 (KST 기준)": new Date(o.created_at).toLocaleString('ko-KR')
        };
    });

    // 가상 워크북 및 시트 생성
    const worksheet = XLSX.utils.json_to_sheet(excelData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "통계 집계결과(Orders)");
    
    // 파일 다운로드
    const todayStr = new Date().toISOString().split('T')[0];
    XLSX.writeFile(workbook, `SG_LIMU_총주문통계_${todayStr}.xlsx`);
});

// ==========================================
// 5. 기타 제안 기능(견적, 배너, 회원) 더미 로드 함수
// ==========================================
let globalInquiries = [];

window.showInquiryDetail = (id) => {
    const inq = globalInquiries.find(item => String(item.id) === String(id));
    if (!inq) {
        alert('문의 정보를 찾을 수 없습니다.');
        return;
    }
    const dateStr = new Date(inq.created_at).toLocaleString('ko-KR');
    alert(`👤 고객명/기관: ${inq.author || ''}\n📞 연락처: ${inq.phone || ''}\n🕒 접수일시: ${dateStr}\n\n📋 [문의 및 요청내용]\n${inq.title || ''}`);
};

async function fetchInquiries() {
    const tBody = document.getElementById('inquiryTableBody');
    tBody.innerHTML = '<tr><td colspan="7" class="empty-state">고객 문의 데이터를 불러오는 중입니다...</td></tr>';
    
    const { data: inquiries, error } = await db.from('inquiries').select('*').order('created_at', { ascending: false });

    if(error) {
        tBody.innerHTML = `<tr><td colspan="7" class="empty-state" style="color:#e74c3c;"><i class="fa-solid fa-triangle-exclamation"></i> 테이블 구조 불일치 또는 미생성 에러입니다.<br>${error.message}</td></tr>`;
        return;
    }
    
    globalInquiries = inquiries || [];
    
    // [신규] 문의 로드 시 뱃지 업데이트
    const openCount = inquiries.filter(inq => inq.status === 'open').length;
    updateInquiryBadge(openCount);

    if(inquiries.length === 0) {
        tBody.innerHTML = `<tr><td colspan="7" class="empty-state">접수된 견적/상담 문의 내역이 없습니다. (고객의 연락을 기다리는 중)</td></tr>`;
        return;
    }

    tBody.innerHTML = '';
    inquiries.forEach(inq => {
        const tr = document.createElement('tr');
        const dateStr = new Date(inq.created_at).toLocaleString('ko-KR');
        
        let statusBadge = '';
        if(inq.status === 'open') statusBadge = '<span style="background:#e74c3c;color:#fff;padding:4px 8px;border-radius:12px;font-size:0.8rem;"><i class="fa-solid fa-circle-exclamation"></i> 신규접수</span>';
        else if(inq.status === 'processing') statusBadge = '<span style="background:#f39c12;color:#fff;padding:4px 8px;border-radius:12px;font-size:0.8rem;"><i class="fa-solid fa-spinner"></i> 확인중</span>';
        else statusBadge = '<span style="background:#2ecc71;color:#fff;padding:4px 8px;border-radius:12px;font-size:0.8rem;"><i class="fa-solid fa-check"></i> 답변완료</span>';

        tr.innerHTML = `
            <td>#${inq.id}</td>
            <td style="font-weight:600;">${inq.author}</td>
            <td>${inq.phone}</td>
            <td style="text-align:left; max-width:250px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${inq.title}">${inq.title}</td>
            <td style="font-size:0.9rem; color:#666;">${dateStr}</td>
            <td>${statusBadge}</td>
            <td>
                <select onchange="updateInquiryStatus('${inq.id}', this.value)" style="padding:5px; border-radius:4px; border:1px solid #ccc; font-size:0.9rem;">
                    <option value="open" ${inq.status === 'open' ? 'selected' : ''}>대기중</option>
                    <option value="processing" ${inq.status === 'processing' ? 'selected' : ''}>확인(처리)중</option>
                    <option value="closed" ${inq.status === 'closed' ? 'selected' : ''}>답변완료</option>
                </select>
                <button class="action-btn" style="margin-left:10px; color:#3498db" onclick="showInquiryDetail('${inq.id}')" title="내용 전체보기"><i class="fa-solid fa-envelope-open-text"></i></button>
            </td>
        `;
        tBody.appendChild(tr);
    });
}

// 문의 상태 (답변완료 등) 변경 저장 함수 (전역)
window.updateInquiryStatus = async function(id, newStatus) {
    const { error } = await db.from('inquiries').update({ status: newStatus }).eq('id', id);
    if (error) {
        alert('상태 변경 중 오류: ' + error.message);
    } else {
        fetchInquiries(); // 화면 자동 재로딩 (뱃지 업데이트도 포함됨)
    }
}

// [신규] 사이드바 문의 알림 뱃지 업데이트 함수
function updateInquiryBadge(count) {
    const badge = document.getElementById('inquiryBadge');
    if (!badge) return;
    
    if (count > 0) {
        badge.textContent = count > 99 ? '99+' : count;
        badge.style.display = 'inline-block';
    } else {
        badge.style.display = 'none';
    }
}

// [신규] 초기 로드 시 또는 주기적으로 새 문의 확인
async function checkNewInquiries() {
    try {
        const { data, error } = await db.from('inquiries').select('id').eq('status', 'open');
        if (!error && data) {
            updateInquiryBadge(data.length);
        }
    } catch (e) {
        console.warn("New inquiry check failed:", e);
    }
}
// [신규] 실시간 DB 변경 감시 (문의사항 자동 갱신)
function setupRealtimeListeners() {
    if (!db) return;

    // inquiries 테이블의 변경사항을 실시간 감시
    db.channel('inquiries-realtime')
      .on('postgres_changes', { event: '*', table: 'inquiries', schema: 'public' }, (payload) => {
          console.log('Realtime Inquiry Update:', payload);
          // 변경 발생 시 뱃지 자동 갱신
          checkNewInquiries();
          
          // 현재 문의 탭을 보고 있다면 리스트도 자동 갱신
          const activeTab = document.querySelector('.nav-item.active');
          if (activeTab && activeTab.getAttribute('data-target') === 'tab-inquiries') {
              fetchInquiries();
          }
      })
      .subscribe();
}

let globalBanners = []; // 배너 데이터 캐시

// 안전한 링크 URL 생성 함수 (href="#"로 제품전후관리 탭으로 튕기는 현상 방지)
function getSafeLinkUrl(url) {
    if (!url) return '';
    const trimmed = String(url).trim();
    if (!trimmed || trimmed === '#') return '';
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.includes('.html') || trimmed.startsWith('#')) {
        return trimmed;
    }
    return `https://${trimmed}`;
}

async function fetchBanners() {
    // banners 테이블에서 데이터 가져오기 (순서 필드 기준 오름차순)
    const { data: banners, error } = await db.from('banners').select('*').order('display_order', { ascending: true }).order('created_at', { ascending: false });

    if (error) {
        bannerTableBody.innerHTML = `<tr><td colspan="7" class="empty-state" style="color:#e74c3c;">데이터베이스에 'banners' 테이블을 먼저 생성해주세요.<br>${error.message}</td></tr>`;
        return;
    }

    globalBanners = banners || [];

    if (globalBanners.length === 0) {
        bannerTableBody.innerHTML = '<tr><td colspan="7" class="empty-state">현재 등록된 배너/팝업이 없습니다.</td></tr>';
        return;
    }

    bannerTableBody.innerHTML = '';
    globalBanners.forEach(b => {
        const tr = document.createElement('tr');
        const imgHtml = b.image_url ? `<img src="${b.image_url}" class="td-img" style="width:100px; height:auto; object-fit:contain; border-radius:4px; border:1px solid #eee;" alt="배너 이미지">` : `<div style="color:#999; font-size:0.8rem;">이미지 없음</div>`;
        const typeBadge = b.type === 'slide' ? '<span style="background:#3498db; color:#fff; padding:3px 8px; border-radius:3px; font-size:0.8rem; font-weight:600;">메인 슬라이드</span>' : '<span style="background:#9b59b6; color:#fff; padding:3px 8px; border-radius:3px; font-size:0.8rem; font-weight:600;">팝업창</span>';
        
        // 상태 토글 스위치 (활성/비활성)
        const statusHtml = `
            <select onchange="updateBannerStatus('${b.id}', this.value)" style="padding:4px 8px; border-radius:4px; border:1px solid #ccc; font-size:0.85rem; background:#fff; cursor:pointer;">
                <option value="true" ${b.is_active ? 'selected' : ''}>노출 중</option>
                <option value="false" ${!b.is_active ? 'selected' : ''}>숨김</option>
            </select>
        `;
        
        const dateStr = b.created_at ? new Date(b.created_at).toLocaleDateString('ko-KR') : '-';

        // 링크 컬럼: 링크가 없으면 링크 추가 버튼, 있으면 안전한 링크와 수정 버튼 노출
        let linkCellHtml = '';
        const safeUrl = getSafeLinkUrl(b.link_url);
        if (safeUrl) {
            linkCellHtml = `
                <div style="display:flex; align-items:center; gap:6px; max-width:220px;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#2563eb; text-decoration:none; max-width:160px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:0.85rem; font-weight:500;" title="${safeUrl}">
                        <i class="fa-solid fa-arrow-up-right-from-square" style="font-size:0.75rem; margin-right:3px;"></i>${b.link_url}
                    </a>
                    <button class="action-btn edit" onclick="openBannerModal('${b.id}')" title="링크 수정" style="padding:2px 6px; font-size:0.75rem; border:1px solid #cbd5e1; border-radius:3px; background:#fff; cursor:pointer;">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                </div>
            `;
        } else {
            linkCellHtml = `
                <button type="button" class="btn-secondary" onclick="openBannerModal('${b.id}')" style="font-size:0.8rem; padding:3px 8px; border-radius:4px; border:1px dashed #94a3b8; background:#f8fafc; color:#475569; cursor:pointer; display:inline-flex; align-items:center; gap:4px;" title="이 배너에 링크를 추가합니다">
                    <i class="fa-solid fa-plus"></i> 링크 추가
                </button>
            `;
        }

        tr.innerHTML = `
            <td>${imgHtml}</td>
            <td>${typeBadge}</td>
            <td>${linkCellHtml}</td>
            <td style="font-weight:bold;">${b.display_order || 0}</td>
            <td>${dateStr}</td>
            <td>${statusHtml}</td>
            <td>
                <div style="display:flex; gap:6px; justify-content:center;">
                    <button class="action-btn edit" onclick="openBannerModal('${b.id}')" title="배너 및 링크 수정" style="cursor:pointer;"><i class="fa-solid fa-pen-to-square"></i></button>
                    <button class="action-btn delete" onclick="deleteBanner('${b.id}')" title="삭제" style="cursor:pointer;"><i class="fa-solid fa-trash"></i></button>
                </div>
            </td>
        `;
        bannerTableBody.appendChild(tr);
    });
}

// 상태 즉시 업데이트 함수 (전역)
window.updateBannerStatus = async function(id, isActiveStr) {
    const isActive = isActiveStr === 'true';
    const { error } = await db.from('banners').update({ is_active: isActive }).eq('id', id);
    if(error) alert('상태 변경 오류: ' + error.message);
};

window.deleteBanner = async function(id) {
    if(confirm('이 배너를 영구적으로 삭제하시겠습니까?')) {
        const { error } = await db.from('banners').delete().eq('id', id);
        if(error) alert('삭제 실패: ' + error.message);
        else fetchBanners();
    }
};

// ==========================================
// 6. 배너 모달 제어 및 링크 도우미 로직
// ==========================================
window.populateBannerProductSelect = function() {
    const pSelect = document.getElementById('bannerProductSelect');
    if (!pSelect) return;
    
    if (globalProducts && globalProducts.length > 0) {
        let opts = '<option value="">-- 이동할 제품을 선택하세요 (' + globalProducts.length + '개) --</option>';
        globalProducts.forEach(p => {
            const name = (p.name || '무제한 상품').replace(/"/g, '&quot;');
            opts += `<option value="product-detail.html?id=${p.id}">[${p.id}] ${name}</option>`;
        });
        pSelect.innerHTML = opts;
    } else {
        if (typeof fetchProducts === 'function') {
            fetchProducts().then(() => {
                if (globalProducts && globalProducts.length > 0) {
                    let opts = '<option value="">-- 이동할 제품을 선택하세요 (' + globalProducts.length + '개) --</option>';
                    globalProducts.forEach(p => {
                        const name = (p.name || '무제한 상품').replace(/"/g, '&quot;');
                        opts += `<option value="product-detail.html?id=${p.id}">[${p.id}] ${name}</option>`;
                    });
                    pSelect.innerHTML = opts;
                }
            });
        }
    }
};

window.populateBannerCategorySelect = function() {
    const cSelect = document.getElementById('bannerCategorySelect');
    if (!cSelect) return;

    let opts = '<option value="">-- 카테고리 선택 --</option>';
    if (SITE_CATEGORIES && typeof SITE_CATEGORIES === 'object') {
        for (const mKey in SITE_CATEGORIES) {
            const major = SITE_CATEGORIES[mKey];
            if (!major) continue;
            opts += `<option value="category.html?major=${mKey}">[대분류] ${major.label || mKey}</option>`;
            if (major.middles) {
                for (const midKey in major.middles) {
                    const mid = major.middles[midKey];
                    const midLabel = typeof mid === 'string' ? mid : (mid.label || midKey);
                    opts += `<option value="category.html?major=${mKey}&middle=${midKey}">　└ [중분류] ${midLabel}</option>`;
                }
            }
        }
    }
    cSelect.innerHTML = opts;
};

window.handleBannerLinkTypeChange = function(type) {
    const pSelect = document.getElementById('bannerProductSelect');
    const cSelect = document.getElementById('bannerCategorySelect');
    const pageSelect = document.getElementById('bannerPageSelect');
    
    if (pSelect) pSelect.style.display = (type === 'product') ? 'block' : 'none';
    if (cSelect) cSelect.style.display = (type === 'category') ? 'block' : 'none';
    if (pageSelect) pageSelect.style.display = (type === 'page') ? 'block' : 'none';

    if (type === 'product') {
        populateBannerProductSelect();
    } else if (type === 'category') {
        populateBannerCategorySelect();
    }
};

window.applyBannerProductLink = function(val) {
    if (!val) return;
    bannerLinkUrlInput.value = val;
};

window.applyBannerCategoryLink = function(val) {
    if (!val) return;
    bannerLinkUrlInput.value = val;
};

window.applyBannerPageLink = function(val) {
    if (!val) return;
    bannerLinkUrlInput.value = val;
};

window.testBannerLink = function() {
    const val = bannerLinkUrlInput.value.trim();
    if (!val) {
        alert('이동할 링크 주소가 비어있습니다.');
        return;
    }
    const safeUrl = getSafeLinkUrl(val);
    window.open(safeUrl, '_blank');
};

window.clearBannerLink = function() {
    bannerLinkUrlInput.value = '';
    const typeSelect = document.getElementById('bannerLinkTypeSelect');
    if (typeSelect) typeSelect.value = 'direct';
    handleBannerLinkTypeChange('direct');
};

function openBannerModal(bannerId = null) {
    populateBannerProductSelect();
    populateBannerCategorySelect();

    const typeSelect = document.getElementById('bannerLinkTypeSelect');
    if (typeSelect) typeSelect.value = 'direct';
    handleBannerLinkTypeChange('direct');

    saveBannerMsg.textContent = '';
    saveBannerBtn.disabled = false;

    if (bannerId && typeof bannerId === 'string' && bannerId.trim() !== '') {
        // 수정 모드
        const b = globalBanners.find(item => String(item.id) === String(bannerId));
        if (!b) {
            alert('배너 정보를 찾을 수 없습니다.');
            return;
        }

        bannerModalTitle.textContent = '배너/팝업 정보 및 링크 수정';
        bannerIdInput.value = b.id;
        bannerTypeInput.value = b.type || 'slide';
        bannerIsActiveInput.value = b.is_active ? 'true' : 'false';
        bannerLinkUrlInput.value = b.link_url || '';
        bannerDisplayOrderInput.value = b.display_order || 0;
        bannerImageUrl.value = b.image_url || '';
        bannerImageFile.value = '';
        
        if (b.image_url) {
            bannerImagePreview.innerHTML = `<img src="${b.image_url}" style="width:100%; height:100%; object-fit:contain;" alt="Banner Preview"><div style="font-size:0.75rem; color:#666; margin-top:4px;">* 새 이미지 선택 시에만 이미지가 교체됩니다.</div>`;
        } else {
            bannerImagePreview.innerHTML = '<i class="fa-regular fa-image" style="font-size: 2rem; color: #ccc;"></i>';
        }

        // 링크 형태에 따라 셀렉트 박스 자동 선택
        if (b.link_url && b.link_url.includes('product-detail.html?id=')) {
            if (typeSelect) typeSelect.value = 'product';
            handleBannerLinkTypeChange('product');
            setTimeout(() => {
                const pSelect = document.getElementById('bannerProductSelect');
                if (pSelect) pSelect.value = b.link_url;
            }, 100);
        } else if (b.link_url && b.link_url.includes('category.html')) {
            if (typeSelect) typeSelect.value = 'category';
            handleBannerLinkTypeChange('category');
            setTimeout(() => {
                const cSelect = document.getElementById('bannerCategorySelect');
                if (cSelect) cSelect.value = b.link_url;
            }, 100);
        }

        saveBannerBtn.textContent = '수정 완료';
    } else {
        // 신규 등록 모드
        bannerModalTitle.textContent = '새 배너/팝업 등록';
        bannerIdInput.value = '';
        bannerTypeInput.value = 'slide';
        bannerIsActiveInput.value = 'true';
        bannerLinkUrlInput.value = '';
        bannerDisplayOrderInput.value = '0';
        bannerImageUrl.value = '';
        bannerImageFile.value = '';
        bannerImagePreview.innerHTML = '<i class="fa-regular fa-image" style="font-size: 2rem; color: #ccc;"></i>';
        saveBannerBtn.textContent = '저장하기';
    }
    
    bannerModalOverlay.style.display = 'flex';
}

function closeBannerModal() { bannerModalOverlay.style.display = 'none'; }

if (addBannerBtn) addBannerBtn.addEventListener('click', () => openBannerModal());
if (closeBannerModalBtn) closeBannerModalBtn.addEventListener('click', closeBannerModal);
if (cancelBannerModalBtn) cancelBannerModalBtn.addEventListener('click', closeBannerModal);

bannerImageFile.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (e) => { bannerImagePreview.innerHTML = `<img src="${e.target.result}" style="width:100%; height:100%; object-fit:contain;" alt="Preview">`; };
        reader.readAsDataURL(file);
    }
});

saveBannerBtn.addEventListener('click', async () => {
    const file = bannerImageFile.files[0];
    const bId = bannerIdInput.value;
    const bType = bannerTypeInput.value;
    const isActive = bannerIsActiveInput.value === 'true';
    const linkUrl = bannerLinkUrlInput.value.trim();
    const displayOrder = parseInt(bannerDisplayOrderInput.value) || 0;
    
    // 신규 등록 시 이미지는 필수, 수정 시에는 기존 이미지가 있으면 됨
    if (!bId && !file && !bannerImageUrl.value) {
        saveBannerMsg.textContent = '배너 이미지를 첨부해주세요.';
        return;
    }

    saveBannerBtn.disabled = true;
    saveBannerBtn.textContent = '저장 중...';

    const payload = {
        type: bType,
        is_active: isActive,
        link_url: linkUrl || null,
        display_order: displayOrder
    };

    // 이미지 파일 업로드 로직 (bucket명: banner-images)
    if (file) {
        try {
            const publicUrl = await processAndUploadImage(file, 'banner-images', 'banners');
            payload.image_url = publicUrl;
        } catch (uploadErr) {
            saveBannerMsg.textContent = '이미지 업로드 오류: ' + uploadErr.message;
            saveBannerBtn.disabled = false;
            saveBannerBtn.textContent = bId ? '수정 완료' : '저장하기';
            return;
        }
    } else if (bannerImageUrl.value) {
        payload.image_url = bannerImageUrl.value;
    }

    let resultError = null;
    if (bId) {
        // 기존 배너 정보 및 링크 업데이트
        const { error } = await db.from('banners').update(payload).eq('id', bId);
        resultError = error;
    } else {
        // 신규 배너 등록
        const { error } = await db.from('banners').insert([payload]);
        resultError = error;
    }
    
    if (resultError) {
        saveBannerMsg.textContent = (bId ? '수정 실패: ' : '등록 실패: ') + resultError.message;
        saveBannerBtn.disabled = false; 
        saveBannerBtn.textContent = bId ? '수정 완료' : '저장하기';
    } else {
        closeBannerModal();
        fetchBanners();
    }
});
// ------------------------------------------
// 7. [신규] 배너/팝업 관리 내 서브 탭 및 베스트 상품 관리
// ------------------------------------------
window.switchBannerSubTab = function(type) {
    // 탭 버튼 스타일 업데이트
    document.querySelectorAll('#tab-banners .sub-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.type === type);
    });
    
    // 섹션 표시 업데이트
    document.querySelectorAll('.banner-subtab-pane').forEach(pane => {
        pane.classList.toggle('active', pane.id === `banner-subtab-${type}`);
    });

    // 데이터 로드
    if (type === 'banner') fetchBanners();
    else if (type === 'best') initBestProductManage();
}

let currentBestSection = 'home_best_rfid';
let SITE_BEST_SECTIONS = [];
const DEFAULT_BEST_SECTIONS = [
    { id: 'home_best_rfid', label: 'RFID 시스템' },
    { id: 'home_best_supplies', label: '도서관 용품' },
    { id: 'home_best_furniture', label: '도서관 가구' },
    { id: 'home_best_sign', label: '사인물' }
];

async function fetchBestSections() {
    try {
        const { data, error } = await db.from('site_configs').select('value').eq('key', 'site_best_sections').single();
        if (error || !data) {
            SITE_BEST_SECTIONS = DEFAULT_BEST_SECTIONS;
            if (!data) await db.from('site_configs').upsert({ key: 'site_best_sections', value: DEFAULT_BEST_SECTIONS });
        } else {
            SITE_BEST_SECTIONS = data.value;
        }
    } catch (e) {
        SITE_BEST_SECTIONS = DEFAULT_BEST_SECTIONS;
    }
}

async function initBestProductManage() {
    // 섹션 정보 먼저 로드
    await fetchBestSections();
    renderBestSectionButtons();

    // 상품 목록 체크박스 렌더링
    if (globalProducts.length === 0) {
        fetchProducts().then(() => renderBestProductCheckboxes());
    } else {
        renderBestProductCheckboxes();
    }

    // 저장 버튼 이벤트
    const saveBtn = document.getElementById('saveBestDisplayBtn');
    if (saveBtn && !saveBtn.dataset.init) {
        saveBtn.onclick = saveBestProductDisplay;
        saveBtn.dataset.init = "true";
    }

    // 초기 섹션 로드
    if (SITE_BEST_SECTIONS.length > 0) {
        if (!SITE_BEST_SECTIONS.find(s => s.id === currentBestSection)) {
            currentBestSection = SITE_BEST_SECTIONS[0].id;
        }
        selectBestSection(currentBestSection, SITE_BEST_SECTIONS.find(s => s.id === currentBestSection).label);
    }
}

function renderBestSectionButtons() {
    const grid = document.getElementById('bestSectionGrid');
    if (!grid) return;

    grid.innerHTML = SITE_BEST_SECTIONS.map(s => `
        <button class="minor-btn ${currentBestSection === s.id ? 'active' : ''}" 
                onclick="selectBestSection('${s.id}', '${s.label}')">
            ${s.label}
        </button>
    `).join('');
}

// 섹션 관리 모달 기능
window.openBestSectionModal = function() {
    renderBestSectionRows();
    document.getElementById('bestSectionModal').style.display = 'flex';
}

window.closeBestSectionModal = function() {
    document.getElementById('bestSectionModal').style.display = 'none';
}

function renderBestSectionRows() {
    const container = document.getElementById('bestSectionListContainer');
    if (!container) return;
    
    container.innerHTML = SITE_BEST_SECTIONS.map((s, index) => `
        <div class="best-section-row" style="display:flex; gap:10px; align-items:center;">
            <input type="text" class="form-control" placeholder="섹션 ID (영문)" value="${s.id}" style="flex:1;">
            <input type="text" class="form-control" placeholder="섹션명 (한글)" value="${s.label}" style="flex:2;">
            <button class="action-btn delete" onclick="this.parentElement.remove()"><i class="fa-solid fa-trash"></i></button>
        </div>
    `).join('');
}

window.addBestSectionRow = function() {
    const container = document.getElementById('bestSectionListContainer');
    const div = document.createElement('div');
    div.className = 'best-section-row';
    div.style.cssText = "display:flex; gap:10px; align-items:center;";
    div.innerHTML = `
        <input type="text" class="form-control" placeholder="섹션 ID (영문)" style="flex:1;">
        <input type="text" class="form-control" placeholder="섹션명 (한글)" style="flex:2;">
        <button class="action-btn delete" onclick="this.parentElement.remove()"><i class="fa-solid fa-trash"></i></button>
    `;
    container.appendChild(div);
}

window.saveBestSectionConfig = async function() {
    const rows = document.querySelectorAll('.best-section-row');
    const newSections = [];
    let hasEmpty = false;

    rows.forEach(row => {
        const inputs = row.querySelectorAll('input');
        const id = inputs[0].value.trim();
        const label = inputs[1].value.trim();
        if (!id || !label) hasEmpty = true;
        newSections.push({ id, label });
    });

    if (hasEmpty) {
        alert('모든 필드를 채워주세요.');
        return;
    }

    const saveBtn = document.getElementById('saveBestSectionBtn');
    saveBtn.disabled = true;
    saveBtn.innerText = '저장 중...';

    const { error } = await db.from('site_configs').upsert({
        key: 'site_best_sections',
        value: newSections
    });

    if (error) {
        alert('저장 실패: ' + error.message);
    } else {
        SITE_BEST_SECTIONS = newSections;
        renderBestSectionButtons();
        alert('섹션 구성이 저장되었습니다. 메인 페이지에도 반영됩니다.');
        closeBestSectionModal();
    }
    saveBtn.disabled = false;
    saveBtn.innerText = '설정 저장';
}

function renderBestProductCheckboxes() {
    const grid = document.getElementById('bestProductCheckboxGrid');
    if (!grid) return;

    if (globalProducts.length === 0) {
        grid.innerHTML = '<div style="color:#999; text-align:center; width:100%;">등록된 제품이 없습니다.</div>';
        return;
    }

    grid.innerHTML = globalProducts.map(p => {
        const displayCategory = getProductCategoryPath(p);
        const cleanName = cleanHTMLAttr(p.name);
        return `
        <label style="display:flex; align-items:center; gap:8px; padding:10px; background:#fff; border:1px solid #ddd; border-radius:4px; cursor:pointer; transition:background 0.2s;">
            <input type="checkbox" class="best-item-cb" value="${p.id}" style="transform:scale(1.3); margin-right:5px;">
            <div style="font-size:0.95rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${cleanName}">
                <span style="color:#2980b9; font-size:0.75rem; font-weight:bold;">[${displayCategory}]</span><br>
                ${p.name}
            </div>
        </label>
        `;
    }).join('');

    // 체크박스 변경 시 정렬 리스트 갱신 연동
    grid.querySelectorAll('.best-item-cb').forEach(cb => {
        cb.addEventListener('change', () => {
            updateBestProductSortListFromCheckbox(cb);
        });
    });
    
    // 현재 섹션의 데이터로 체크 상태 복구
    loadBestProductDisplay(currentBestSection);
}

// [신규] 체크박스 상태에 따라 베스트 상품 정렬 목록 업데이트
function updateBestProductSortListFromCheckbox(cb) {
    const sortList = document.getElementById('bestProductSortList');
    if (!sortList) return;

    const placeholder = sortList.querySelector('div[style*="color:#999"]');
    if (placeholder) {
        sortList.innerHTML = '';
    }

    const productId = cb.value;
    const labelWrapper = cb.closest('label');
    const productName = labelWrapper ? labelWrapper.querySelector('div').innerText.split('\n').pop().trim() : '알 수 없는 상품';

    if (cb.checked) {
        if (sortList.querySelector(`.best-sort-item[data-id="${productId}"]`)) return;

        const sortItem = document.createElement('div');
        sortItem.className = 'best-sort-item';
        sortItem.dataset.id = productId;
        sortItem.style.cssText = "display:flex; align-items:center; gap:10px; padding:10px; background:#fff; border:1px solid #ddd; border-radius:6px; cursor:grab; box-shadow:0 2px 5px rgba(0,0,0,0.02);";
        sortItem.innerHTML = `
            <i class="fa-solid fa-grip-vertical drag-handle" style="color:#aaa; cursor:grab;"></i>
            <span style="font-size:0.95rem; font-weight:600; color:#333; flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${productName}</span>
            <button class="best-sort-remove-btn" type="button" style="color:#e74c3c; background:none; border:none; cursor:pointer;" onclick="removeBestProductFromSortList('${productId}')"><i class="fa-solid fa-xmark"></i></button>
        `;
        sortList.appendChild(sortItem);
    } else {
        const existingItem = sortList.querySelector(`.best-sort-item[data-id="${productId}"]`);
        if (existingItem) {
            existingItem.remove();
        }
    }

    if (sortList.children.length === 0) {
        sortList.innerHTML = '<div style="color:#999; text-align:center; padding: 40px 0; width:100%;">왼쪽에서 상품을 선택하면 여기에 표시됩니다.</div>';
    }

    if (typeof Sortable !== 'undefined') {
        Sortable.create(sortList, {
            handle: '.drag-handle',
            animation: 150
        });
    }
}

// [신규] 베스트 상품 정렬 목록에서 삭제 연동
window.removeBestProductFromSortList = (productId) => {
    const cb = document.querySelector(`.best-item-cb[value="${productId}"]`);
    if (cb) {
        cb.checked = false;
        cb.dispatchEvent(new Event('change'));
    } else {
        const sortList = document.getElementById('bestProductSortList');
        const existingItem = sortList ? sortList.querySelector(`.best-sort-item[data-id="${productId}"]`) : null;
        if (existingItem) {
            existingItem.remove();
            if (sortList && sortList.children.length === 0) {
                sortList.innerHTML = '<div style="color:#999; text-align:center; padding: 40px 0; width:100%;">왼쪽에서 상품을 선택하면 여기에 표시됩니다.</div>';
            }
        }
    }
};

window.selectBestSection = function(sectionId, sectionName) {
    currentBestSection = sectionId;
    
    // 버튼 스타일 업데이트
    document.querySelectorAll('#bestSectionGrid .minor-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('onclick').includes(`'${sectionId}'` || sectionId));
    });

    // 상태창 업데이트
    document.getElementById('currentBestSelectionName').innerText = sectionName;

    // 데이터 로드
    loadBestProductDisplay(sectionId);
}

async function loadBestProductDisplay(sectionId) {
    const sortList = document.getElementById('bestProductSortList');
    if (!sortList) return;

    sortList.innerHTML = '<div style="color:#999; text-align:center; padding: 40px 0; width:100%;">로딩 중...</div>';

    const { data: configData } = await db.from('site_configs').select('value').eq('key', 'display_' + sectionId).single();
    const selectedIds = configData ? configData.value : [];
    
    const checkboxes = document.querySelectorAll('.best-item-cb');
    checkboxes.forEach(cb => {
        cb.checked = selectedIds.includes(cb.value);
    });

    sortList.innerHTML = '';
    selectedIds.forEach(id => {
        const p = globalProducts.find(prod => prod.id === id);
        if (!p) return;

        const sortItem = document.createElement('div');
        sortItem.className = 'best-sort-item';
        sortItem.dataset.id = p.id;
        sortItem.style.cssText = "display:flex; align-items:center; gap:10px; padding:10px; background:#fff; border:1px solid #ddd; border-radius:6px; cursor:grab; box-shadow:0 2px 5px rgba(0,0,0,0.02);";
        sortItem.innerHTML = `
            <i class="fa-solid fa-grip-vertical drag-handle" style="color:#aaa; cursor:grab;"></i>
            <span style="font-size:0.95rem; font-weight:600; color:#333; flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.name}</span>
            <button class="best-sort-remove-btn" type="button" style="color:#e74c3c; background:none; border:none; cursor:pointer;" onclick="removeBestProductFromSortList('${p.id}')"><i class="fa-solid fa-xmark"></i></button>
        `;
        sortList.appendChild(sortItem);
    });

    if (sortList.children.length === 0) {
        sortList.innerHTML = '<div style="color:#999; text-align:center; padding: 40px 0; width:100%;">왼쪽에서 상품을 선택하면 여기에 표시됩니다.</div>';
    }

    if (typeof Sortable !== 'undefined') {
        Sortable.create(sortList, {
            handle: '.drag-handle',
            animation: 150
        });
    }
}

async function saveBestProductDisplay() {
    if (!currentBestSection) return;
    
    const saveBtn = document.getElementById('saveBestDisplayBtn');
    const originalText = saveBtn.innerHTML;
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 저장 중...';

    // 정렬 목록에서 순서대로 ID 추출하여 저장
    const sortItems = document.querySelectorAll('#bestProductSortList .best-sort-item');
    const selectedIds = Array.from(sortItems).map(item => item.dataset.id);

    const { error } = await db.from('site_configs').upsert({
        key: 'display_' + currentBestSection,
        value: selectedIds
    });

    if (error) {
        alert('저장 실패: ' + error.message);
    } else {
        const sectionName = document.getElementById('currentBestSelectionName').innerText;
        alert(`[${sectionName}] 베스트 상품 전시 순서가 성공적으로 저장되었습니다.`);
    }

    saveBtn.disabled = false;
    saveBtn.innerHTML = originalText;
}

// ------------------------------------------
// 이미지 업로드 및 최적화 전역 헬퍼 함수
// ------------------------------------------
async function processAndUploadImage(inputSource, bucket, folder = 'details') {
    return new Promise((resolve, reject) => {
        if (!inputSource) {
            return reject(new Error('업로드할 이미지 원본이 없습니다.'));
        }

        const img = new Image();
        img.crossOrigin = 'anonymous';

        img.onload = async () => {
            try {
                const origW = img.naturalWidth || img.width;
                const origH = img.naturalHeight || img.height;
                if (!origW || !origH) {
                    throw new Error('이미지 크기를 측정할 수 없습니다.');
                }
                const ratio = origW / origH;

                let maxW, maxH, quality = 0.96;

                if (ratio < 0.95) {
                    // 세로형 상세페이지 이미지 (긴 통배너/상세 설명)
                    // 텍스트 및 상세 사양 가독성을 위해 가로 해상도를 2560px 초고화질로 확보
                    maxW = 2560;
                    maxH = 40000;
                    quality = 0.98;
                } else if (ratio > 1.2) {
                    // 가로형 배너/설명 이미지
                    maxW = 2560;
                    maxH = 1440;
                    quality = 0.96;
                } else {
                    // 정사각형 / 표준 비율 이미지 (상품 대표 이미지 등)
                    maxW = 1600;
                    maxH = 1600;
                    quality = 0.96;
                }

                let targetW = origW;
                let targetH = origH;

                // 비율을 유지하면서 최대 해상도 내로 다운스케일링 (원본이 규격보다 작으면 축소 안함)
                if (origW > maxW || origH > maxH) {
                    const widthRatio = maxW / origW;
                    const heightRatio = maxH / origH;
                    const scaleRatio = Math.min(widthRatio, heightRatio);
                    targetW = Math.round(origW * scaleRatio);
                    targetH = Math.round(origH * scaleRatio);
                }

                let blobToUpload;

                // 원본 규격 이내이며 File/Blob인 경우 재압축 없이 원본 그대로 저장하여 화질 저하 방지
                if (origW <= maxW && origH <= maxH && (inputSource instanceof Blob)) {
                    blobToUpload = inputSource;
                } else {
                    // 캔버스를 이용한 고화질 비구빅/스무딩 렌더링
                    const canvas = document.createElement('canvas');
                    canvas.width = targetW;
                    canvas.height = targetH;
                    const ctx = canvas.getContext('2d');

                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'high';
                    ctx.drawImage(img, 0, 0, targetW, targetH);

                    const isPng = (inputSource.type === 'image/png') || (typeof inputSource === 'string' && inputSource.startsWith('data:image/png'));
                    const mimeType = isPng ? 'image/png' : 'image/jpeg';

                    blobToUpload = await new Promise((resBlob) => {
                        canvas.toBlob((b) => resBlob(b), mimeType, quality);
                    });
                }

                const fileExt = blobToUpload.type === 'image/png' ? 'png' : 'jpg';
                const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
                const filePath = `${folder}/${fileName}`;

                const { error: uploadError } = await db.storage.from(bucket).upload(filePath, blobToUpload, {
                    contentType: blobToUpload.type,
                    upsert: true
                });

                if (uploadError) throw uploadError;

                const { data: { publicUrl } } = db.storage.from(bucket).getPublicUrl(filePath);
                resolve(publicUrl);
            } catch (err) {
                console.error('[processAndUploadImage Error]', err);
                reject(err);
            }
        };

        img.onerror = (err) => reject(new Error('이미지 로드 중 오류가 발생했습니다.'));

        if (typeof inputSource === 'string') {
            img.src = inputSource;
        } else if (inputSource instanceof Blob) {
            img.src = URL.createObjectURL(inputSource);
        } else {
            reject(new Error('유효하지 않은 이미지 입력 형식입니다.'));
        }
    });
}

async function uploadDataUrl(dataUrl, bucket, folder = 'details') {
    return processAndUploadImage(dataUrl, bucket, folder);
}
window.processAndUploadImage = processAndUploadImage;
window.uploadDataUrl = uploadDataUrl;

// ------------------------------------------
// 8. [신규] 상세페이지 관리 로직 (멀티 제품 대응)
// ------------------------------------------
let currentPageDataKey = ''; // 기본값 비워둠 (targetPageId 값이 없을 수 있음)
let specRowCounter = 0;      // [신규] Quill 에디터 고유 ID 발급용 카운터
let featureBlockCounter = 0;  // [신규] Quill 에디터 고유 ID 발급용 카운터
let purchaseGuideQuill = null;
let currentReviews = [];
let currentQnas = [];

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function initPageManageTab() {
    const targetSelect = document.getElementById('targetPageId');
    const majorFilter = document.getElementById('pageMajorFilter');
    const middleFilter = document.getElementById('pageMiddleFilter');
    const subFilter = document.getElementById('pageSubFilter');
    
    // 카테고리 필터 초기화
    if (majorFilter && !majorFilter.dataset.init) {
        // 대분류 채우기
        const sortedMajors = Object.keys(SITE_CATEGORIES).sort((a, b) => (SITE_CATEGORIES[a].order || 0) - (SITE_CATEGORIES[b].order || 0));
        majorFilter.innerHTML = '<option value="all">전체 대분류</option>' + 
            sortedMajors.map(key => `<option value="${key}">${SITE_CATEGORIES[key].label}</option>`).join('');

        majorFilter.addEventListener('change', () => {
            const mKey = majorFilter.value;
            // 중분류 업데이트
            if (mKey === 'all') {
                middleFilter.innerHTML = '<option value="all">전체 중분류</option>';
            } else {
                const major = SITE_CATEGORIES[mKey];
                const sortedMiddles = Object.keys(major.middles).sort((a, b) => (major.middles[a].order || 0) - (major.middles[b].order || 0));
                middleFilter.innerHTML = '<option value="all">전체 중분류</option>' + 
                    sortedMiddles.map(key => `<option value="${key}">${major.middles[key].label}</option>`).join('');
            }
            subFilter.innerHTML = '<option value="all">전체 소분류</option>';
            renderPageManageProducts();
        });

        middleFilter.addEventListener('change', () => {
            const mKey = majorFilter.value;
            const midKey = middleFilter.value;
            // 소분류 업데이트
            if (midKey === 'all') {
                subFilter.innerHTML = '<option value="all">전체 소분류</option>';
            } else {
                const middle = SITE_CATEGORIES[mKey].middles[midKey];
                const sortedSubs = [...middle.subs].sort((a, b) => (a.order || 0) - (b.order || 0));
                subFilter.innerHTML = '<option value="all">전체 소분류</option>' + 
                    sortedSubs.map(s => `<option value="${s.id}">${s.label}</option>`).join('');
            }
            renderPageManageProducts();
        });

        subFilter.addEventListener('change', () => {
            renderPageManageProducts();
        });

        majorFilter.dataset.init = "true";
    }

    const savePageBtn = document.getElementById('savePageBtn');
    const addSpecBtn = document.getElementById('addSpecBtn');
    const specContainer = document.getElementById('specContainer');
    const addFeatureBtn = document.getElementById('addFeatureBtn');
    const featureContainer = document.getElementById('featureContainer');
    
    const pageMainImage = document.getElementById('pageMainImage');
    const pageMainImagePreview = document.getElementById('pageMainImagePreview');
    const pageDetailImage = document.getElementById('pageDetailImage');
    const pageDetailImagePreview = document.getElementById('pageDetailImagePreview');
    const pageDescription = document.getElementById('pageDescription');

    // 구매안내, 후기, Q&A 에디터 및 모달 초기화
    initPurchaseGuideEditor();
    initAdminReviewAndQnaModals();

    // 1. 제품 선택 변경 시 로드
    targetSelect.addEventListener('change', (e) => {
        if (!e.target.value) {
            currentPageDataKey = '';
            clearPageManageUI();
            return;
        }
        currentPageDataKey = 'pageData_' + e.target.value;
        loadPageData();
    });

    // 2. 항목 추가 버튼들
    if(addSpecBtn && !addSpecBtn.dataset.init) {
        addSpecBtn.addEventListener('click', () => createSpecRow('', ''));
        addSpecBtn.dataset.init = "true";
    }
    if(addFeatureBtn && !addFeatureBtn.dataset.init) {
        addFeatureBtn.addEventListener('click', () => createFeatureBlock('', ''));
        addFeatureBtn.dataset.init = "true";
    }

    // 3. 이미지 미리보기 처리
    if (pageMainImagePreview && typeof Sortable !== 'undefined') {
        new Sortable(pageMainImagePreview, {
            animation: 150,
            ghostClass: 'sortable-ghost',
            filter: 'button, i.fa-image',
            preventOnFilter: false
        });
    }
    if (pageDetailImagePreview && typeof Sortable !== 'undefined') {
        new Sortable(pageDetailImagePreview, {
            animation: 150,
            ghostClass: 'sortable-ghost',
            filter: 'button, i.fa-image',
            preventOnFilter: false
        });
    }

    if(pageMainImage && !pageMainImage.dataset.init) {
        pageMainImage.addEventListener('change', (e) => {
            const placeholder = pageMainImagePreview.querySelector('i.fa-image');
            if (placeholder) {
                placeholder.remove();
            }
            Array.from(e.target.files).forEach(file => {
                const reader = new FileReader();
                reader.onload = (ev) => {
                    const wrapper = document.createElement('div');
                    wrapper.style.cssText = "position: relative; display: inline-block; cursor: grab;";
                    const img = document.createElement('img');
                    img.src = ev.target.result;
                    img.style.cssText = "width:80px; height:80px; object-fit:contain; border-radius:4px; border:1px solid #ddd;";
                    const delBtn = document.createElement('button');
                    delBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
                    delBtn.style.cssText = "position:absolute; top:-5px; right:-5px; background:red; color:white; border:none; border-radius:50%; width:20px; height:20px; cursor:pointer; font-size:12px; display:flex; align-items:center; justify-content:center; z-index:1;";
                    delBtn.onclick = () => {
                        wrapper.remove();
                        if (pageMainImagePreview.children.length === 0) {
                            pageMainImagePreview.innerHTML = '<i class="fa-regular fa-image" style="font-size: 2rem; color: #ccc; margin:auto;"></i>';
                        }
                    };
                    wrapper.appendChild(img);
                    wrapper.appendChild(delBtn);
                    pageMainImagePreview.appendChild(wrapper);
                };
                reader.readAsDataURL(file);
            });
        });
        pageMainImage.dataset.init = "true";
    }

    if(pageDetailImage && !pageDetailImage.dataset.init) {
        pageDetailImage.addEventListener('change', (e) => {
            const placeholder = pageDetailImagePreview.querySelector('i.fa-image');
            if (placeholder) {
                placeholder.remove();
            }
            Array.from(e.target.files).forEach(file => {
                const reader = new FileReader();
                reader.onload = (ev) => {
                    const wrapper = document.createElement('div');
                    wrapper.style.cssText = "position: relative; display: inline-block; max-width: 100%; cursor: grab;";
                    const img = document.createElement('img');
                    img.src = ev.target.result;
                    img.style.cssText = "max-width:100%; border-radius:4px; border:1px solid #eee; display:block;";
                    const delBtn = document.createElement('button');
                    delBtn.innerHTML = '<i class="fa-solid fa-trash"></i> 삭제';
                    delBtn.style.cssText = "position:absolute; top:10px; right:10px; background:rgba(255,0,0,0.8); color:white; border:none; border-radius:4px; padding:5px 10px; cursor:pointer; font-size:14px; box-shadow: 0 2px 4px rgba(0,0,0,0.2); z-index:1;";
                    delBtn.onclick = () => {
                        wrapper.remove();
                        if (pageDetailImagePreview.children.length === 0) {
                            pageDetailImagePreview.innerHTML = '<i class="fa-regular fa-image" style="font-size: 2rem; color: #ccc;"></i>';
                        }
                    };
                    wrapper.appendChild(img);
                    wrapper.appendChild(delBtn);
                    pageDetailImagePreview.appendChild(wrapper);
                };
                reader.readAsDataURL(file);
            });
        });
        pageDetailImage.dataset.init = "true";
    }

    // 4. 저장 버튼
    if(savePageBtn && !savePageBtn.dataset.init) {
        savePageBtn.addEventListener('click', async () => {
            if (!targetSelect.value) {
                alert('수정할 대상 제품을 먼저 선택하세요.');
                return;
            }

            const originalBtnText = savePageBtn.innerHTML;
            savePageBtn.disabled = true;
            savePageBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 저장 중...';

            try {
                // 1. 대표 사진들 처리 (신규인 경우 업로드)
                const mainImageElements = Array.from(pageMainImagePreview.querySelectorAll('img'));
                const mainImages = [];
                for (const img of mainImageElements) {
                    if (img.src.startsWith('data:')) {
                        const url = await uploadDataUrl(img.src, 'product-images');
                        mainImages.push(url);
                    } else if (img.src.startsWith('http')) {
                        mainImages.push(img.src);
                    }
                }

                // 2. 상세 이미지들 처리
                const detailImageElements = Array.from(pageDetailImagePreview.querySelectorAll('img'));
                const detailImages = [];
                for (const img of detailImageElements) {
                    if (img.src.startsWith('data:')) {
                        const url = await uploadDataUrl(img.src, 'product-images');
                        detailImages.push(url);
                    } else if (img.src.startsWith('http')) {
                        detailImages.push(img.src);
                    }
                }

                const purchaseGuideContent = (purchaseGuideQuill && purchaseGuideQuill.getText().trim() !== '') ? purchaseGuideQuill.root.innerHTML : '';

                const data = {
                    mainImages: mainImages,
                    detailImages: detailImages,
                    description: pageDescription ? pageDescription.value : '',
                    specStyle: document.getElementById('specStyle').value,
                    featureStyle: document.getElementById('featureStyle').value,
                    tableColors: {
                        headerBg: document.getElementById('specTableHeadBg') ? document.getElementById('specTableHeadBg').value : '#f9f9f9',
                        headerColor: document.getElementById('specTableHeadColor') ? document.getElementById('specTableHeadColor').value : '#333333',
                        borderColor: document.getElementById('specTableBorderColor') ? document.getElementById('specTableBorderColor').value : '#dddddd',
                        cellBg: document.getElementById('specTableCellBg') ? document.getElementById('specTableCellBg').value : '#ffffff'
                    },
                    specs: [],
                    features: [],
                    purchaseGuide: purchaseGuideContent,
                    reviews: currentReviews,
                    qnas: currentQnas
                };

                
                specContainer.querySelectorAll('.spec-row').forEach(row => {
                    const keyInput = row.querySelector('.spec-key');
                    const editorContainer = row.querySelector('.spec-val-editor');
                    const headBgInput = row.querySelector('.spec-row-head-bg');
                    const headColorInput = row.querySelector('.spec-row-head-color');
                    const cellBgInput = row.querySelector('.spec-row-cell-bg');
                    if(keyInput && keyInput.value) {
                        const valHTML = editorContainer && editorContainer.__quill ? editorContainer.__quill.root.innerHTML : (row.querySelectorAll('input')[1] ? row.querySelectorAll('input')[1].value : '');
                        data.specs.push({
                            key: keyInput.value,
                            val: valHTML,
                            headBg: headBgInput ? headBgInput.value : null,
                            headColor: headColorInput ? headColorInput.value : null,
                            cellBg: cellBgInput ? cellBgInput.value : null
                        });
                    }
                });

                
                featureContainer.querySelectorAll('.feature-block').forEach(block => {
                    const titleInput = block.querySelector('.feature-title');
                    const titleEditor = block.querySelector('.feature-title-editor');
                    
                    let titleHTML = '';
                    if (titleEditor && titleEditor.__quill) {
                        titleHTML = titleEditor.__quill.root.innerHTML;
                    } else if (titleInput) {
                        titleHTML = titleInput.value;
                    }
                    
                    const editorContainer = block.querySelector('.feature-desc-editor');
                    const descHTML = editorContainer && editorContainer.__quill ? editorContainer.__quill.root.innerHTML : (block.querySelector('textarea') ? block.querySelector('textarea').value : '');
                    
                    if (titleHTML && titleHTML.trim() !== '' && titleHTML !== '<p><br></p>') {
                        data.features.push({ title: titleHTML, desc: descHTML });
                    }
                });
                
                // [변경] localStorage 대신 Supabase site_configs 테이블에 저장
                const { error: configError } = await db.from('site_configs').upsert({
                    key: currentPageDataKey,
                    value: data
                });
                
                if (configError) throw configError;
                
                const productName = targetSelect.options[targetSelect.selectedIndex].text;
                alert(`[${productName}] 상세페이지 설정(구매안내/후기/Q&A 포함)이 성공적으로 저장되었습니다.`);
                
                // 업로드 후 미리보기의 src를 새 URL로 교체 (다시 저장할 때 재업로드 방지)
                loadPageData(); 

            } catch (error) {
                console.error('Save Error:', error);
                alert('저장 중 오류가 발생했습니다: ' + error.message);
            } finally {
                savePageBtn.disabled = false;
                savePageBtn.innerHTML = originalBtnText;
            }
        });
        savePageBtn.dataset.init = "true";
    }

    // 초기 데이터 로드
    if (targetSelect.value) {
        currentPageDataKey = 'pageData_' + targetSelect.value;
        loadPageData();
    } else {
        // 제품 목록이 아직 없는 경우
        currentPageDataKey = '';
    }
}

function createSpecRow(key = '', val = '', headBg = null, headColor = null, cellBg = null) {
    const specContainer = document.getElementById('specContainer');
    const row = document.createElement('div');
    row.className = 'spec-row';
    row.style.cssText = "display:flex; gap:12px; align-items:flex-start; margin-bottom:12px; background:#f9fafb; padding:12px; border-radius:8px; border:1px solid #e2e8f0;";
    
    specRowCounter++;
    const qId = 'spec_val_' + Date.now() + '_' + specRowCounter + '_' + Math.floor(Math.random()*100000);
    const tId = 'toolbar_' + qId;

    const defaultHeadBg = document.getElementById('specTableHeadBg') ? document.getElementById('specTableHeadBg').value : '#f9f9f9';
    const defaultHeadColor = document.getElementById('specTableHeadColor') ? document.getElementById('specTableHeadColor').value : '#333333';
    const defaultCellBg = document.getElementById('specTableCellBg') ? document.getElementById('specTableCellBg').value : '#ffffff';

    const curHeadBg = headBg || defaultHeadBg;
    const curHeadColor = headColor || defaultHeadColor;
    const curCellBg = cellBg || defaultCellBg;
    
    row.innerHTML = `
        <div style="flex:1; display:flex; flex-direction:column; gap:6px;">
            <input type="text" class="form-control spec-key" placeholder="항목명 (예: 크기)" value="${key}" style="font-weight:600;">
            <div style="display:flex; align-items:center; gap:6px; background:#fff; padding:5px 8px; border-radius:6px; border:1px solid #cbd5e0;" title="이 항목만 개별 색상 지정">
                <span style="font-size:0.75rem; color:#4a5568; font-weight:700; white-space:nowrap;"><i class="fa-solid fa-palette" style="color:#3182ce;"></i> 개별색상:</span>
                <input type="color" class="spec-row-head-bg" title="항목명 배경색" value="${curHeadBg}" style="width:24px; height:24px; border:1px solid #ccc; border-radius:4px; padding:1px; cursor:pointer;">
                <input type="color" class="spec-row-head-color" title="항목명 글자색" value="${curHeadColor}" style="width:24px; height:24px; border:1px solid #ccc; border-radius:4px; padding:1px; cursor:pointer;">
                <input type="color" class="spec-row-cell-bg" title="내용 셀 배경색" value="${curCellBg}" style="width:24px; height:24px; border:1px solid #ccc; border-radius:4px; padding:1px; cursor:pointer;">
            </div>
        </div>
        <div style="flex:2; background:#fff; min-width:0; display:flex; flex-direction:column; border:1px solid #d4d4d4; border-radius:6px; overflow:hidden;">
            <div id="${tId}" class="excel-toolbar">
                <div class="excel-toolbar-group font-group">
                    <select class="ql-font excel-select font-select">
                        <option value="Malgun Gothic" selected>맑은 고딕</option>
                        <option value="Calibri">Calibri</option>
                        <option value="Pretendard">Pretendard</option>
                        <option value="Gulim">굴림</option>
                        <option value="Dotum">돋움</option>
                        <option value="Gungsuh">궁서</option>
                    </select>
                    <select class="ql-size excel-select size-select">
                        <option value="9px">9</option>
                        <option value="10px">10</option>
                        <option value="11px" selected>11</option>
                        <option value="12px">12</option>
                        <option value="14px">14</option>
                        <option value="16px">16</option>
                        <option value="18px">18</option>
                        <option value="20px">20</option>
                        <option value="24px">24</option>
                        <option value="30px">30</option>
                        <option value="36px">36</option>
                    </select>
                    <button class="excel-btn ql-excel-size-up" type="button" title="글꼴 크기 크게">가<sup>▲</sup></button>
                    <button class="excel-btn ql-excel-size-down" type="button" title="글꼴 크기 작게">가<sub>▼</sub></button>
                </div>
                <div class="excel-toolbar-divider"></div>
                <div class="excel-toolbar-group style-group">
                    <button class="ql-bold excel-btn bold-btn" type="button" title="굵게">가</button>
                    <button class="ql-italic excel-btn italic-btn" type="button" title="기울임꼴">가</button>
                    <button class="ql-underline excel-btn underline-btn" type="button" title="밑줄">가</button>
                </div>
                <div class="excel-toolbar-divider"></div>
                <div class="excel-toolbar-group color-group">
                    <select class="ql-background excel-color-picker" title="채우기 색"></select>
                    <select class="ql-color excel-color-picker" title="글꼴 색"></select>
                </div>
                <div class="excel-toolbar-label">글꼴</div>
            </div>
            <div id="${qId}" class="spec-val-editor" style="min-height: 80px; border:none !important; padding: 10px;">${val}</div>
        </div>
        <button class="action-btn delete" onclick="this.parentElement.remove()" style="margin-top:5px;"><i class="fa-solid fa-circle-minus"></i></button>
    `;

    specContainer.appendChild(row);
    
    if (typeof Quill !== 'undefined') {
        const quill = new Quill('#' + qId, {
            theme: 'snow',
            modules: {
                toolbar: '#' + tId
            }
        });
        row.querySelector('.spec-val-editor').__quill = quill;
        
        // 폰트 크기 증감 기능 바인딩
        const EXCEL_SIZES = ['9px', '10px', '11px', '12px', '14px', '16px', '18px', '20px', '24px', '30px', '36px'];
        row.querySelector('.ql-excel-size-up').addEventListener('click', () => {
            const range = quill.getSelection();
            if (!range) return;
            const formats = quill.getFormat(range);
            let currentSize = formats.size || '11px';
            let index = EXCEL_SIZES.indexOf(currentSize);
            if (index === -1) index = EXCEL_SIZES.indexOf('11px');
            if (index < EXCEL_SIZES.length - 1) {
                quill.format('size', EXCEL_SIZES[index + 1]);
            }
        });
        
        row.querySelector('.ql-excel-size-down').addEventListener('click', () => {
            const range = quill.getSelection();
            if (!range) return;
            const formats = quill.getFormat(range);
            let currentSize = formats.size || '11px';
            let index = EXCEL_SIZES.indexOf(currentSize);
            if (index === -1) index = EXCEL_SIZES.indexOf('11px');
            if (index > 0) {
                quill.format('size', EXCEL_SIZES[index - 1]);
            }
        });
    }
}

function createFeatureBlock(title, desc) {
    const featureContainer = document.getElementById('featureContainer');
    const block = document.createElement('div');
    block.className = 'feature-block';
    block.style.cssText = "background:#f9f9f9; padding:15px; border-radius:6px; border:1px solid #eee; display:flex; flex-direction:column; gap:8px;";
    
    featureBlockCounter++;
    const qId = 'feat_desc_' + Date.now() + '_' + featureBlockCounter + '_' + Math.floor(Math.random()*100000);
    const tId = 'toolbar_' + qId;
    const qId_title = 'feat_title_' + Date.now() + '_' + featureBlockCounter + '_' + Math.floor(Math.random()*100000);
    const tId_title = 'toolbar_' + qId_title;
    
    block.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <span style="font-size:0.85rem; font-weight:bold; color:#555;"><i class="fa-solid fa-heading"></i> 특징 제목</span>
            <button class="action-btn delete" onclick="this.parentElement.parentElement.remove()"><i class="fa-solid fa-trash"></i> 삭제</button>
        </div>
        
        <!-- 특징 제목 에디터 -->
        <div style="background:#fff; min-width:0; display:flex; flex-direction:column; border:1px solid #d4d4d4; border-radius:4px; overflow:hidden; margin-bottom: 8px;">
            <div id="${tId_title}" class="excel-toolbar mini-toolbar" style="padding: 4px 8px; background: #f1f3f5; border-bottom: 1px solid #d4d4d4; display: flex; gap: 8px; align-items: center;">
                <div class="excel-toolbar-group font-group" style="display: flex; gap: 4px; align-items: center;">
                    <select class="ql-font excel-select font-select" style="height: 24px; font-size: 11px; padding: 0 4px;">
                        <option value="Malgun Gothic" selected>맑은 고딕</option>
                        <option value="Calibri">Calibri</option>
                        <option value="Pretendard">Pretendard</option>
                        <option value="Gulim">굴림</option>
                        <option value="Dotum">돋움</option>
                        <option value="Gungsuh">궁서</option>
                    </select>
                    <select class="ql-size excel-select size-select" style="height: 24px; font-size: 11px; padding: 0 4px;">
                        <option value="12px">12</option>
                        <option value="14px">14</option>
                        <option value="16px" selected>16</option>
                        <option value="18px">18</option>
                        <option value="20px">20</option>
                        <option value="24px">24</option>
                        <option value="30px">30</option>
                    </select>
                </div>
                <div style="width: 1px; height: 16px; background: #ddd; margin: 0 4px;"></div>
                <div class="excel-toolbar-group style-group" style="display: flex; gap: 4px;">
                    <button class="ql-bold excel-btn bold-btn" type="button" title="굵게" style="width: 24px; height: 24px; line-height: 22px; font-size: 11px; padding:0; border-radius:3px;">가</button>
                </div>
                <div style="width: 1px; height: 16px; background: #ddd; margin: 0 4px;"></div>
                <div class="excel-toolbar-group color-group" style="display: flex; gap: 4px;">
                    <select class="ql-color excel-color-picker" title="글꼴 색" style="height: 24px; font-size: 11px;"></select>
                </div>
                <div style="margin-left: auto; font-size: 10px; color: #888; font-weight: bold;">제목 편집기</div>
            </div>
            <div id="${qId_title}" class="feature-title-editor" style="min-height: 38px; border:none !important; padding: 8px 12px; font-weight: bold; font-size: 16px; background:#fff;">${title || ''}</div>
        </div>

        <div style="font-size:0.85rem; font-weight:bold; color:#555; margin-bottom:2px;"><i class="fa-solid fa-align-left"></i> 특징 설명</div>
        <div style="background:#fff; min-width:0; display:flex; flex-direction:column; border:1px solid #d4d4d4; border-radius:4px; overflow:hidden;">
            <div id="${tId}" class="excel-toolbar">
                <div class="excel-toolbar-group font-group">
                    <select class="ql-font excel-select font-select">
                        <option value="Malgun Gothic" selected>맑은 고딕</option>
                        <option value="Calibri">Calibri</option>
                        <option value="Pretendard">Pretendard</option>
                        <option value="Gulim">굴림</option>
                        <option value="Dotum">돋움</option>
                        <option value="Gungsuh">궁서</option>
                    </select>
                    <select class="ql-size excel-select size-select">
                        <option value="9px">9</option>
                        <option value="10px">10</option>
                        <option value="11px" selected>11</option>
                        <option value="12px">12</option>
                        <option value="14px">14</option>
                        <option value="16px">16</option>
                        <option value="18px">18</option>
                        <option value="20px">20</option>
                        <option value="24px">24</option>
                        <option value="30px">30</option>
                        <option value="36px">36</option>
                    </select>
                    <button class="excel-btn ql-excel-size-up" type="button" title="글꼴 크기 크게">가<sup>▲</sup></button>
                    <button class="excel-btn ql-excel-size-down" type="button" title="글꼴 크기 작게">가<sub>▼</sub></button>
                </div>
                <div class="excel-toolbar-divider"></div>
                <div class="excel-toolbar-group style-group">
                    <button class="ql-bold excel-btn bold-btn" type="button" title="굵게">가</button>
                    <button class="ql-italic excel-btn italic-btn" type="button" title="기울임꼴">가</button>
                    <button class="ql-underline excel-btn underline-btn" type="button" title="밑줄">가</button>
                </div>
                <div class="excel-toolbar-divider"></div>
                <div class="excel-toolbar-group color-group">
                    <select class="ql-background excel-color-picker" title="채우기 색"></select>
                    <select class="ql-color excel-color-picker" title="글꼴 색"></select>
                </div>
                <div class="excel-toolbar-label">글꼴</div>
            </div>
            <div id="${qId}" class="feature-desc-editor" style="min-height: 120px; border:none !important; padding: 10px;">${desc}</div>
        </div>
    `;
    featureContainer.appendChild(block);
    
    if (typeof Quill !== 'undefined') {
        // 제목 에디터 초기화
        const quillTitle = new Quill('#' + qId_title, {
            theme: 'snow',
            modules: {
                toolbar: {
                    container: '#' + tId_title
                }
            }
        });
        block.querySelector('.feature-title-editor').__quill = quillTitle;

        // 설명 에디터 초기화
        const quill = new Quill('#' + qId, {
            theme: 'snow',
            modules: {
                toolbar: '#' + tId
            }
        });
        block.querySelector('.feature-desc-editor').__quill = quill;
        
        // 폰트 크기 증감 기능 바인딩
        const EXCEL_SIZES = ['9px', '10px', '11px', '12px', '14px', '16px', '18px', '20px', '24px', '30px', '36px'];
        block.querySelector('.ql-excel-size-up').addEventListener('click', () => {
            const range = quill.getSelection();
            if (!range) return;
            const formats = quill.getFormat(range);
            let currentSize = formats.size || '11px';
            let index = EXCEL_SIZES.indexOf(currentSize);
            if (index === -1) index = EXCEL_SIZES.indexOf('11px');
            if (index < EXCEL_SIZES.length - 1) {
                quill.format('size', EXCEL_SIZES[index + 1]);
            }
        });
        
        block.querySelector('.ql-excel-size-down').addEventListener('click', () => {
            const range = quill.getSelection();
            if (!range) return;
            const formats = quill.getFormat(range);
            let currentSize = formats.size || '11px';
            let index = EXCEL_SIZES.indexOf(currentSize);
            if (index === -1) index = EXCEL_SIZES.indexOf('11px');
            if (index > 0) {
                quill.format('size', EXCEL_SIZES[index - 1]);
            }
        });
    }
}

    // [신규] 특징 및 규격 레이아웃 카드 선택 및 동기화 함수
    function updateFeatureStylePreview() {
        const select = document.getElementById('featureStyle');
        if (!select) return;
        
        const val = select.value || 'type-a';
        document.querySelectorAll('.feature-style-cards .style-card').forEach(card => {
            if (card.dataset.value === val) {
                card.style.borderColor = '#2980b9';
                card.style.boxShadow = '0 4px 12px rgba(41, 128, 185, 0.15)';
                card.style.background = '#f1f8ff';
            } else {
                card.style.borderColor = '#e2e8f0';
                card.style.boxShadow = 'none';
                card.style.background = '#fff';
            }
        });
    }

    function updateSpecStylePreview() {
        const select = document.getElementById('specStyle');
        if (!select) return;
        
        const val = select.value || 'type-a';
        document.querySelectorAll('.spec-style-cards .style-card').forEach(card => {
            if (card.dataset.value === val) {
                card.style.borderColor = '#2980b9';
                card.style.boxShadow = '0 4px 12px rgba(41, 128, 185, 0.15)';
                card.style.background = '#f1f8ff';
            } else {
                card.style.borderColor = '#e2e8f0';
                card.style.boxShadow = 'none';
                card.style.background = '#fff';
            }
        });
    }

    // 카드 클릭 이벤트 바인딩 함수 (최초 1회만 등록)
    function bindStylePreviewEvents() {
        const fSelect = document.getElementById('featureStyle');
        const sSelect = document.getElementById('specStyle');
        if (fSelect) fSelect.addEventListener('change', updateFeatureStylePreview);
        if (sSelect) sSelect.addEventListener('change', updateSpecStylePreview);

        document.querySelectorAll('.feature-style-cards .style-card').forEach(card => {
            card.addEventListener('click', () => {
                if (fSelect) {
                    fSelect.value = card.dataset.value;
                    fSelect.dispatchEvent(new Event('change'));
                }
            });
        });

        document.querySelectorAll('.spec-style-cards .style-card').forEach(card => {
            card.addEventListener('click', () => {
                if (sSelect) {
                    sSelect.value = card.dataset.value;
                    sSelect.dispatchEvent(new Event('change'));
                }
            });
        });
    }

    function updateTableColorPreview() {
        const headBg = document.getElementById('specTableHeadBg') ? document.getElementById('specTableHeadBg').value : '#f9f9f9';
        const headColor = document.getElementById('specTableHeadColor') ? document.getElementById('specTableHeadColor').value : '#333333';
        const border = document.getElementById('specTableBorderColor') ? document.getElementById('specTableBorderColor').value : '#dddddd';
        const cellBg = document.getElementById('specTableCellBg') ? document.getElementById('specTableCellBg').value : '#ffffff';

        const prevHead = document.getElementById('prevHead');
        const prevCell = document.getElementById('prevCell');
        const prevTable = document.getElementById('colorPreviewTable');

        if (prevHead) {
            prevHead.style.backgroundColor = headBg;
            prevHead.style.color = headColor;
            prevHead.style.borderColor = border;
        }
        if (prevCell) {
            prevCell.style.backgroundColor = cellBg;
            prevCell.style.borderColor = border;
        }
        if (prevTable) {
            prevTable.style.borderColor = border;
        }
    }

    function syncRowsToGlobalColors() {
        const headBg = document.getElementById('specTableHeadBg') ? document.getElementById('specTableHeadBg').value : '#f9f9f9';
        const headColor = document.getElementById('specTableHeadColor') ? document.getElementById('specTableHeadColor').value : '#333333';
        const cellBg = document.getElementById('specTableCellBg') ? document.getElementById('specTableCellBg').value : '#ffffff';

        document.querySelectorAll('.spec-row').forEach(row => {
            const hBgInput = row.querySelector('.spec-row-head-bg');
            const hColorInput = row.querySelector('.spec-row-head-color');
            const cBgInput = row.querySelector('.spec-row-cell-bg');
            if (hBgInput) hBgInput.value = headBg;
            if (hColorInput) hColorInput.value = headColor;
            if (cBgInput) cBgInput.value = cellBg;
        });
    }

    function initTableColorControls() {
        const pairs = [
            ['specTableHeadBg', 'specTableHeadBgText'],
            ['specTableHeadColor', 'specTableHeadColorText'],
            ['specTableBorderColor', 'specTableBorderColorText'],
            ['specTableCellBg', 'specTableCellBgText']
        ];

        pairs.forEach(([colorId, textId]) => {
            const colorEl = document.getElementById(colorId);
            const textEl = document.getElementById(textId);
            if (!colorEl || !textEl) return;

            colorEl.addEventListener('input', () => {
                textEl.value = colorEl.value.toUpperCase();
                updateTableColorPreview();
                syncRowsToGlobalColors();
            });
            colorEl.addEventListener('change', () => {
                textEl.value = colorEl.value.toUpperCase();
                updateTableColorPreview();
                syncRowsToGlobalColors();
            });

            textEl.addEventListener('input', () => {
                let val = textEl.value.trim();
                if (!val.startsWith('#') && (val.length === 3 || val.length === 6)) {
                    val = '#' + val;
                }
                if (/^#[0-9A-F]{6}$/i.test(val) || /^#[0-9A-F]{3}$/i.test(val)) {
                    colorEl.value = val;
                    updateTableColorPreview();
                    syncRowsToGlobalColors();
                }
            });
        });

        // Preset buttons
        document.querySelectorAll('.table-color-settings .preset-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const hBg = btn.dataset.headerBg;
                const hColor = btn.dataset.headerColor;
                const border = btn.dataset.border;
                const cBg = btn.dataset.cellBg;

                if (hBg && document.getElementById('specTableHeadBg')) {
                    document.getElementById('specTableHeadBg').value = hBg;
                    document.getElementById('specTableHeadBgText').value = hBg.toUpperCase();
                }
                if (hColor && document.getElementById('specTableHeadColor')) {
                    document.getElementById('specTableHeadColor').value = hColor;
                    document.getElementById('specTableHeadColorText').value = hColor.toUpperCase();
                }
                if (border && document.getElementById('specTableBorderColor')) {
                    document.getElementById('specTableBorderColor').value = border;
                    document.getElementById('specTableBorderColorText').value = border.toUpperCase();
                }
                if (cBg && document.getElementById('specTableCellBg')) {
                    document.getElementById('specTableCellBg').value = cBg;
                    document.getElementById('specTableCellBgText').value = cBg.toUpperCase();
                }
                updateTableColorPreview();
                syncRowsToGlobalColors();
            });
        });

        const applyAllBtn = document.getElementById('applyAllRowsColorBtn');
        if (applyAllBtn) {
            applyAllBtn.addEventListener('click', (e) => {
                e.preventDefault();
                syncRowsToGlobalColors();
            });
        }

        updateTableColorPreview();
    }

    
    // 즉시 바인딩 실행
    bindStylePreviewEvents();
    initTableColorControls();


    async function loadPageData() {
        if(!currentPageDataKey) {
            clearPageManageUI();
            return;
        }

        try {
            // [변경] localStorage 대신 Supabase site_configs 테이블에서 로드
            console.log('[DEBUG] loadPageData key:', currentPageDataKey);
            const { data: configData, error } = await db.from('site_configs').select('value').eq('key', currentPageDataKey).single();
            console.log('[DEBUG] loadPageData raw:', configData, 'error:', error);
            if (error && error.code !== 'PGRST116') {
                console.warn('Failed to load page config:', error);
            }
            const rawData = configData ? configData.value : null;
            
            clearPageManageUI();

            if(!rawData) return;
            const data = rawData;
            
            const specContainer = document.getElementById('specContainer');
            const featureContainer = document.getElementById('featureContainer');
            const pageMainImagePreview = document.getElementById('pageMainImagePreview');
            const pageDetailImagePreview = document.getElementById('pageDetailImagePreview');
            const pageDescription = document.getElementById('pageDescription');

            if(data.mainImages && data.mainImages.length > 0) {
                pageMainImagePreview.innerHTML = '';
                data.mainImages.forEach(src => {
                    const wrapper = document.createElement('div');
                    wrapper.style.cssText = "position: relative; display: inline-block; cursor: grab;";
                    const img = document.createElement('img');
                    img.src = src; img.style.cssText = "width:80px; height:80px; object-fit:contain; border-radius:4px; border:1px solid #ddd;";
                    const delBtn = document.createElement('button');
                    delBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
                    delBtn.style.cssText = "position:absolute; top:-5px; right:-5px; background:red; color:white; border:none; border-radius:50%; width:20px; height:20px; cursor:pointer; font-size:12px; display:flex; align-items:center; justify-content:center; z-index:1;";
                    delBtn.onclick = () => {
                        wrapper.remove();
                        if (pageMainImagePreview.children.length === 0) {
                            pageMainImagePreview.innerHTML = '<i class="fa-regular fa-image" style="font-size: 2rem; color: #ccc; margin:auto;"></i>';
                        }
                    };
                    wrapper.appendChild(img);
                    wrapper.appendChild(delBtn);
                    pageMainImagePreview.appendChild(wrapper);
                });
            }
            if(data.detailImages || data.detailImage) {
                pageDetailImagePreview.innerHTML = '';
                const imgs = data.detailImages || [data.detailImage];
                imgs.forEach(src => {
                    if(!src) return;
                    const wrapper = document.createElement('div');
                    wrapper.style.cssText = "position: relative; display: inline-block; max-width: 100%; cursor: grab;";
                    const img = document.createElement('img');
                    img.src = src;
                    img.style.cssText = "max-width:100%; border-radius:4px; border:1px solid #eee; display:block;";
                    const delBtn = document.createElement('button');
                    delBtn.innerHTML = '<i class="fa-solid fa-trash"></i> 삭제';
                    delBtn.style.cssText = "position:absolute; top:10px; right:10px; background:rgba(255,0,0,0.8); color:white; border:none; border-radius:4px; padding:5px 10px; cursor:pointer; font-size:14px; box-shadow: 0 2px 4px rgba(0,0,0,0.2); z-index:1;";
                    delBtn.onclick = () => {
                        wrapper.remove();
                        if (pageDetailImagePreview.children.length === 0) {
                            pageDetailImagePreview.innerHTML = '<i class="fa-regular fa-image" style="font-size: 2rem; color: #ccc;"></i>';
                        }
                    };
                    wrapper.appendChild(img);
                    wrapper.appendChild(delBtn);
                    pageDetailImagePreview.appendChild(wrapper);
                });
            }

            if (pageDescription) pageDescription.value = data.description || '';
            if(data.specStyle) document.getElementById('specStyle').value = data.specStyle;
            if(data.featureStyle) document.getElementById('featureStyle').value = data.featureStyle;

            if (data.tableColors) {
                const tc = data.tableColors;
                if (document.getElementById('specTableHeadBg')) {
                    document.getElementById('specTableHeadBg').value = tc.headerBg || '#f9f9f9';
                    document.getElementById('specTableHeadBgText').value = (tc.headerBg || '#f9f9f9').toUpperCase();
                }
                if (document.getElementById('specTableHeadColor')) {
                    document.getElementById('specTableHeadColor').value = tc.headerColor || '#333333';
                    document.getElementById('specTableHeadColorText').value = (tc.headerColor || '#333333').toUpperCase();
                }
                if (document.getElementById('specTableBorderColor')) {
                    document.getElementById('specTableBorderColor').value = tc.borderColor || '#dddddd';
                    document.getElementById('specTableBorderColorText').value = (tc.borderColor || '#dddddd').toUpperCase();
                }
                if (document.getElementById('specTableCellBg')) {
                    document.getElementById('specTableCellBg').value = tc.cellBg || '#ffffff';
                    document.getElementById('specTableCellBgText').value = (tc.cellBg || '#ffffff').toUpperCase();
                }
            } else {
                if (document.getElementById('specTableHeadBg')) {
                    document.getElementById('specTableHeadBg').value = '#f9f9f9';
                    document.getElementById('specTableHeadBgText').value = '#F9F9F9';
                }
                if (document.getElementById('specTableHeadColor')) {
                    document.getElementById('specTableHeadColor').value = '#333333';
                    document.getElementById('specTableHeadColorText').value = '#333333';
                }
                if (document.getElementById('specTableBorderColor')) {
                    document.getElementById('specTableBorderColor').value = '#dddddd';
                    document.getElementById('specTableBorderColorText').value = '#DDDDDD';
                }
                if (document.getElementById('specTableCellBg')) {
                    document.getElementById('specTableCellBg').value = '#ffffff';
                    document.getElementById('specTableCellBgText').value = '#FFFFFF';
                }
            }
            if (typeof updateTableColorPreview === 'function') updateTableColorPreview();

            updateFeatureStylePreview();
            updateSpecStylePreview();
            if(data.specs) data.specs.forEach(s => createSpecRow(s.key, s.val, s.headBg, s.headColor, s.cellBg));

            if(data.features) data.features.forEach(f => createFeatureBlock(f.title, f.desc));

            // [추가] 구매안내 데이터 로드
            if (purchaseGuideQuill) {
                purchaseGuideQuill.root.innerHTML = data.purchaseGuide || '';
            }

            // [추가] 상품후기 데이터 로드
            currentReviews = Array.isArray(data.reviews) ? data.reviews : [];
            renderAdminReviews();

            // [추가] Q&A 데이터 로드
            currentQnas = Array.isArray(data.qnas) ? data.qnas : [];
            renderAdminQnas();

        } catch (loadErr) {
            console.error('Failed to load detail page data into UI:', loadErr);
            alert('상세페이지 데이터를 화면에 불러오는 중 오류가 발생했습니다. 개발자 도구 콘솔 로그를 확인해 주세요.');
        }
    }

function clearPageManageUI() {
    console.log('[DEBUG] clearPageManageUI called. Stack:', new Error().stack);
    const specContainer = document.getElementById('specContainer');
    const featureContainer = document.getElementById('featureContainer');
    const pageMainImagePreview = document.getElementById('pageMainImagePreview');
    const pageDetailImagePreview = document.getElementById('pageDetailImagePreview');
    const pageDescription = document.getElementById('pageDescription');

    if (specContainer) specContainer.innerHTML = '';
    if (featureContainer) featureContainer.innerHTML = '';
    if (pageMainImagePreview) pageMainImagePreview.innerHTML = '<i class="fa-regular fa-image" style="font-size: 2rem; color: #ccc; margin:auto;"></i>';
    if (pageDetailImagePreview) pageDetailImagePreview.innerHTML = '<i class="fa-regular fa-image" style="font-size: 2rem; color: #ccc;"></i>';
    if (pageDescription) pageDescription.value = '';
    if (document.getElementById('specStyle')) document.getElementById('specStyle').value = 'type-a';
    if (document.getElementById('featureStyle')) document.getElementById('featureStyle').value = 'type-a';

    if (document.getElementById('specTableHeadBg')) {
        document.getElementById('specTableHeadBg').value = '#f9f9f9';
        document.getElementById('specTableHeadBgText').value = '#F9F9F9';
    }
    if (document.getElementById('specTableHeadColor')) {
        document.getElementById('specTableHeadColor').value = '#333333';
        document.getElementById('specTableHeadColorText').value = '#333333';
    }
    if (document.getElementById('specTableBorderColor')) {
        document.getElementById('specTableBorderColor').value = '#dddddd';
        document.getElementById('specTableBorderColorText').value = '#DDDDDD';
    }
    if (document.getElementById('specTableCellBg')) {
        document.getElementById('specTableCellBg').value = '#ffffff';
        document.getElementById('specTableCellBgText').value = '#FFFFFF';
    }
    if (typeof updateTableColorPreview === 'function') updateTableColorPreview();

    updateFeatureStylePreview();
    updateSpecStylePreview();
    
    // 구매안내, 상품후기, Q&A 초기화
    if (purchaseGuideQuill) {
        purchaseGuideQuill.root.innerHTML = '';
    }
    currentReviews = [];
    renderAdminReviews();
    currentQnas = [];
    renderAdminQnas();

    // 파일 인풋도 초기화
    if (document.getElementById('pageMainImage')) document.getElementById('pageMainImage').value = '';
    if (document.getElementById('pageDetailImage')) document.getElementById('pageDetailImage').value = '';
}

// ------------------------------------------
// [신규] 구매안내 / 상품후기 / Q&A 헬퍼 함수군
// ------------------------------------------
function initPurchaseGuideEditor() {
    const editorElem = document.getElementById('pagePurchaseGuideEditor');
    const toolbarElem = document.getElementById('toolbar_purchase_guide');
    if (editorElem && toolbarElem && typeof Quill !== 'undefined' && !purchaseGuideQuill) {
        purchaseGuideQuill = new Quill('#pagePurchaseGuideEditor', {
            theme: 'snow',
            modules: {
                toolbar: '#toolbar_purchase_guide'
            }
        });
    }

    const loadDefaultBtn = document.getElementById('loadDefaultGuideBtn');
    if (loadDefaultBtn && !loadDefaultBtn.dataset.init) {
        loadDefaultBtn.addEventListener('click', () => {
            if (purchaseGuideQuill) {
                if (purchaseGuideQuill.getText().trim() && !confirm('현재 작성된 구매안내 내용이 기본 템플릿으로 대체됩니다. 계속하시겠습니까?')) {
                    return;
                }
                purchaseGuideQuill.root.innerHTML = getDefaultPurchaseGuideHTML();
            }
        });
        loadDefaultBtn.dataset.init = "true";
    }

    const clearBtn = document.getElementById('clearGuideBtn');
    if (clearBtn && !clearBtn.dataset.init) {
        clearBtn.addEventListener('click', () => {
            if (purchaseGuideQuill && confirm('구매안내 내용을 비우시겠습니까? (비워둘 경우 기본 정책이 노출됩니다)')) {
                purchaseGuideQuill.root.innerHTML = '';
            }
        });
        clearBtn.dataset.init = "true";
    }
}

function getDefaultPurchaseGuideHTML() {
    return `<h3 style="color:#2c3e50; font-size:1.15rem; margin-bottom:12px;"><strong><i class="fa-solid fa-truck"></i> [배송 안내]</strong></h3>
<ul style="padding-left:20px; line-height:1.8; color:#4a5568; margin-bottom:20px;">
    <li><strong>배송 방법 :</strong> 본사 직배송 또는 제품별 전용 화물/택배 배송</li>
    <li><strong>출고 기간 :</strong> 결제 확인 후 3~5일 이내 출고 (주말/공휴일 제외, 주문제작 가구의 경우 별도 납품일정 협의)</li>
    <li><strong>배송 지역 :</strong> 전국 전 지역 (제주도 및 도서 산간 지역은 도선료/추가 배송비가 발생할 수 있습니다)</li>
    <li><strong>설치 및 조립 :</strong> 도서관 가구 및 시스템 기기의 경우 전문 설치 기사 방문 설치 서비스를 지원합니다.</li>
</ul>

<h3 style="color:#2c3e50; font-size:1.15rem; margin-bottom:12px;"><strong><i class="fa-solid fa-arrows-rotate"></i> [교환 및 반품 안내]</strong></h3>
<ul style="padding-left:20px; line-height:1.8; color:#4a5568; margin-bottom:20px;">
    <li><strong>접수 기한 :</strong> 상품 수령 후 7일 이내에 고객센터(1544-5703)를 통해 접수해 주셔야 합니다.</li>
    <li><strong>반품/교환 배송비 :</strong> 단순 변심 시 왕복 택배비는 고객님 부담이며, 제품 불량/파손 또는 오배송 시 당사에서 전액 부담합니다.</li>
    <li><strong>교환/반품 불가 기준 :</strong> 포장 개봉 및 사용으로 상품 가치가 훼손된 경우, 조립/설치 완료 후 단순 변심, 맞춤 주문제작 상품으로 제작이 착수된 경우</li>
</ul>

<h3 style="color:#2c3e50; font-size:1.15rem; margin-bottom:12px;"><strong><i class="fa-solid fa-headset"></i> [A/S 및 고객상담 안내]</strong></h3>
<ul style="padding-left:20px; line-height:1.8; color:#4a5568;">
    <li><strong>고객센터 :</strong> 1544-5703 &nbsp;|&nbsp; <strong>팩스 :</strong> 051-518-5985</li>
    <li><strong>운영시간 :</strong> 평일 09:00 ~ 18:00 (점심시간 12:00 ~ 13:00 / 토·일·공휴일 휴무)</li>
    <li><strong>이메일 문의 :</strong> limu101@nate.com</li>
</ul>`;
}

function renderAdminReviews() {
    const container = document.getElementById('adminReviewContainer');
    const statsElem = document.getElementById('adminReviewStats');
    if (!container) return;

    if (statsElem) {
        statsElem.textContent = `(총 ${currentReviews.length}건)`;
    }

    if (currentReviews.length === 0) {
        container.innerHTML = `
            <div style="text-align:center; padding:30px 20px; background:#f8fafc; border:1px dashed #cbd5e0; border-radius:8px; color:#94a3b8;">
                <i class="fa-regular fa-comment-dots" style="font-size:2rem; margin-bottom:8px; display:block;"></i>
                등록된 상품후기가 없습니다. [새 상품후기 직접 등록] 버튼을 눌러 추가해보세요.
            </div>
        `;
        return;
    }

    container.innerHTML = currentReviews.map((rev) => {
        const ratingStars = '⭐'.repeat(Math.max(1, Math.min(5, rev.rating || 5)));
        const isBestBadge = rev.isBest ? `<span style="background:#fef3c7; color:#d97706; padding:3px 8px; border-radius:4px; font-size:0.75rem; font-weight:700;"><i class="fa-solid fa-crown"></i> BEST</span>` : '';
        const adminReplyHTML = rev.adminReply ? `
            <div style="margin-top:10px; background:#f0fdf4; border-left:4px solid #22c55e; padding:10px 14px; border-radius:4px; font-size:0.85rem;">
                <div style="font-weight:700; color:#166534; display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                    <span><i class="fa-solid fa-reply"></i> 에스지라이뮤 관리자 답변</span>
                    <button type="button" class="btn-secondary" onclick="openEditReviewAdmin('${rev.id}')" style="padding:2px 6px; font-size:0.75rem; height:auto;"><i class="fa-solid fa-pen"></i> 답변수정</button>
                </div>
                <div style="color:#374151; white-space:pre-wrap;">${escapeHtml(rev.adminReply)}</div>
            </div>
        ` : `
            <div style="margin-top:8px;">
                <button type="button" class="btn-secondary" onclick="openEditReviewAdmin('${rev.id}')" style="padding:3px 8px; font-size:0.8rem; color:#2563eb;"><i class="fa-solid fa-reply"></i> 관리자 답변 달기</button>
            </div>
        `;

        return `
            <div class="review-admin-card" style="background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:16px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span style="font-size:1.05rem;">${ratingStars}</span>
                        <strong style="color:#1e293b; font-size:0.95rem;">${escapeHtml(rev.author || '고객')}</strong>
                        <span style="color:#94a3b8; font-size:0.8rem;">${rev.date || ''}</span>
                        ${isBestBadge}
                    </div>
                    <div style="display:flex; gap:6px;">
                        <button type="button" class="btn-secondary" onclick="openEditReviewAdmin('${rev.id}')" style="padding:4px 8px; font-size:0.8rem;"><i class="fa-solid fa-pen"></i> 수정</button>
                        <button type="button" class="btn-secondary" onclick="deleteReviewAdmin('${rev.id}')" style="padding:4px 8px; font-size:0.8rem; color:#ef4444;"><i class="fa-solid fa-trash"></i> 삭제</button>
                    </div>
                </div>
                <div style="font-size:0.9rem; color:#334155; line-height:1.6; white-space:pre-wrap;">${escapeHtml(rev.content || '')}</div>
                ${adminReplyHTML}
            </div>
        `;
    }).join('');
}

function renderAdminQnas() {
    const container = document.getElementById('adminQnaContainer');
    const statsElem = document.getElementById('adminQnaStats');
    if (!container) return;

    const pendingCount = currentQnas.filter(q => q.status === 'pending' || !q.answer).length;
    if (statsElem) {
        statsElem.textContent = `(총 ${currentQnas.length}건 / 대기 ${pendingCount}건)`;
    }

    if (currentQnas.length === 0) {
        container.innerHTML = `
            <div style="text-align:center; padding:30px 20px; background:#f8fafc; border:1px dashed #cbd5e0; border-radius:8px; color:#94a3b8;">
                <i class="fa-regular fa-circle-question" style="font-size:2rem; margin-bottom:8px; display:block;"></i>
                등록된 Q&A 문의가 없습니다. [새 Q&A 직접 등록] 버튼을 눌러 자주 묻는 질문을 추가해보세요.
            </div>
        `;
        return;
    }

    container.innerHTML = currentQnas.map(q => {
        const isAnswered = q.status === 'answered' || (q.answer && q.answer.trim() !== '');
        const statusBadge = isAnswered 
            ? `<span style="background:#dcfce7; color:#15803d; padding:3px 8px; border-radius:4px; font-size:0.75rem; font-weight:700;">답변 완료</span>` 
            : `<span style="background:#ffedd5; color:#c2410c; padding:3px 8px; border-radius:4px; font-size:0.75rem; font-weight:700;">답변 대기</span>`;
        const secretBadge = q.isSecret ? `<span style="background:#fee2e2; color:#b91c1c; padding:3px 6px; border-radius:4px; font-size:0.75rem; font-weight:600;"><i class="fa-solid fa-lock"></i> 비밀글</span>` : '';
        
        const answerHTML = isAnswered ? `
            <div style="margin-top:10px; background:#eff6ff; border-left:4px solid #3b82f6; padding:10px 14px; border-radius:4px; font-size:0.85rem;">
                <div style="font-weight:700; color:#1d4ed8; display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                    <span><i class="fa-solid fa-comment-dots"></i> 에스지라이뮤 공식 답변</span>
                    <button type="button" class="btn-secondary" onclick="openEditQnaAdmin('${q.id}')" style="padding:2px 6px; font-size:0.75rem; height:auto;"><i class="fa-solid fa-pen"></i> 답변수정</button>
                </div>
                <div style="color:#374151; white-space:pre-wrap;">${escapeHtml(q.answer)}</div>
            </div>
        ` : `
            <div style="margin-top:8px;">
                <button type="button" class="btn-primary" onclick="openEditQnaAdmin('${q.id}')" style="padding:4px 10px; font-size:0.8rem; background:#3b82f6; border-color:#2563eb;"><i class="fa-solid fa-pen-to-square"></i> 지금 답변 작성하기</button>
            </div>
        `;

        return `
            <div class="qna-admin-card" style="background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:16px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        ${statusBadge}
                        ${secretBadge}
                        <strong style="color:#0f172a; font-size:1rem;">${escapeHtml(q.title || '문의드립니다.')}</strong>
                    </div>
                    <div style="display:flex; gap:6px;">
                        <button type="button" class="btn-secondary" onclick="openEditQnaAdmin('${q.id}')" style="padding:4px 8px; font-size:0.8rem;"><i class="fa-solid fa-pen"></i> 수정/답변</button>
                        <button type="button" class="btn-secondary" onclick="deleteQnaAdmin('${q.id}')" style="padding:4px 8px; font-size:0.8rem; color:#ef4444;"><i class="fa-solid fa-trash"></i> 삭제</button>
                    </div>
                </div>
                <div style="font-size:0.82rem; color:#64748b; margin-bottom:8px;">
                    작성자: <strong>${escapeHtml(q.author || '고객')}</strong> &nbsp;|&nbsp; 작성일: ${q.date || ''}
                </div>
                <div style="font-size:0.9rem; color:#334155; line-height:1.6; white-space:pre-wrap; background:#f8fafc; padding:10px 12px; border-radius:6px; border:1px solid #f1f5f9;">${escapeHtml(q.content || '')}</div>
                ${answerHTML}
            </div>
        `;
    }).join('');
}

function initAdminReviewAndQnaModals() {
    // Review Modal Open
    const openAddReviewBtn = document.getElementById('openAddReviewAdminBtn');
    if (openAddReviewBtn && !openAddReviewBtn.dataset.init) {
        openAddReviewBtn.addEventListener('click', () => {
            document.getElementById('adminReviewId').value = '';
            document.getElementById('adminReviewAuthor').value = '';
            document.getElementById('adminReviewRating').value = '5';
            document.getElementById('adminReviewDate').value = new Date().toISOString().split('T')[0];
            document.getElementById('adminReviewIsBest').checked = false;
            document.getElementById('adminReviewContent').value = '';
            document.getElementById('adminReviewReply').value = '';
            document.getElementById('adminReviewModalTitle').innerHTML = '<i class="fa-solid fa-comment-dots" style="color:#2ecc71;"></i> 새 상품후기 등록';
            document.getElementById('adminReviewModal').classList.add('active');
        });
        openAddReviewBtn.dataset.init = "true";
    }

    const closeReviewModal = () => document.getElementById('adminReviewModal')?.classList.remove('active');
    document.getElementById('closeAdminReviewModalBtn')?.addEventListener('click', closeReviewModal);
    document.getElementById('cancelAdminReviewModalBtn')?.addEventListener('click', closeReviewModal);

    // Save Review
    const saveReviewBtn = document.getElementById('saveAdminReviewBtn');
    if (saveReviewBtn && !saveReviewBtn.dataset.init) {
        saveReviewBtn.addEventListener('click', () => {
            const id = document.getElementById('adminReviewId').value;
            const author = document.getElementById('adminReviewAuthor').value.trim();
            const rating = parseInt(document.getElementById('adminReviewRating').value) || 5;
            const date = document.getElementById('adminReviewDate').value || new Date().toISOString().split('T')[0];
            const isBest = document.getElementById('adminReviewIsBest').checked;
            const content = document.getElementById('adminReviewContent').value.trim();
            const adminReply = document.getElementById('adminReviewReply').value.trim();

            if (!author) {
                alert('작성자 이름을 입력해주세요.');
                return;
            }
            if (!content) {
                alert('후기 내용을 입력해주세요.');
                return;
            }

            if (id) {
                const idx = currentReviews.findIndex(r => r.id === id);
                if (idx !== -1) {
                    currentReviews[idx] = {
                        ...currentReviews[idx],
                        author, rating, date, isBest, content, adminReply,
                        adminReplyDate: adminReply ? (currentReviews[idx].adminReplyDate || new Date().toISOString().split('T')[0]) : null
                    };
                }
            } else {
                currentReviews.unshift({
                    id: 'rev_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
                    author, rating, date, isBest, content, adminReply,
                    adminReplyDate: adminReply ? new Date().toISOString().split('T')[0] : null
                });
            }

            renderAdminReviews();
            closeReviewModal();
        });
        saveReviewBtn.dataset.init = "true";
    }

    // QnA Modal Open
    const openAddQnaBtn = document.getElementById('openAddQnaAdminBtn');
    if (openAddQnaBtn && !openAddQnaBtn.dataset.init) {
        openAddQnaBtn.addEventListener('click', () => {
            document.getElementById('adminQnaId').value = '';
            document.getElementById('adminQnaAuthor').value = '';
            document.getElementById('adminQnaStatus').value = 'pending';
            document.getElementById('adminQnaDate').value = new Date().toISOString().split('T')[0];
            document.getElementById('adminQnaIsSecret').checked = false;
            document.getElementById('adminQnaTitleInput').value = '';
            document.getElementById('adminQnaContent').value = '';
            document.getElementById('adminQnaAnswer').value = '';
            document.getElementById('adminQnaModalTitle').innerHTML = '<i class="fa-solid fa-circle-question" style="color:#3498db;"></i> 새 Q&A 직접 등록';
            document.getElementById('adminQnaModal').classList.add('active');
        });
        openAddQnaBtn.dataset.init = "true";
    }

    const closeQnaModal = () => document.getElementById('adminQnaModal')?.classList.remove('active');
    document.getElementById('closeAdminQnaModalBtn')?.addEventListener('click', closeQnaModal);
    document.getElementById('cancelAdminQnaModalBtn')?.addEventListener('click', closeQnaModal);

    // Save QnA
    const saveQnaBtn = document.getElementById('saveAdminQnaBtn');
    if (saveQnaBtn && !saveQnaBtn.dataset.init) {
        saveQnaBtn.addEventListener('click', () => {
            const id = document.getElementById('adminQnaId').value;
            const author = document.getElementById('adminQnaAuthor').value.trim();
            const statusVal = document.getElementById('adminQnaStatus').value;
            const date = document.getElementById('adminQnaDate').value || new Date().toISOString().split('T')[0];
            const isSecret = document.getElementById('adminQnaIsSecret').checked;
            const title = document.getElementById('adminQnaTitleInput').value.trim();
            const content = document.getElementById('adminQnaContent').value.trim();
            const answer = document.getElementById('adminQnaAnswer').value.trim();

            if (!author) {
                alert('문의 고객명을 입력해주세요.');
                return;
            }
            if (!title) {
                alert('문의 제목을 입력해주세요.');
                return;
            }
            if (!content) {
                alert('문의 상세 내용을 입력해주세요.');
                return;
            }

            const finalStatus = (answer.length > 0) ? 'answered' : statusVal;

            if (id) {
                const idx = currentQnas.findIndex(q => q.id === id);
                if (idx !== -1) {
                    currentQnas[idx] = {
                        ...currentQnas[idx],
                        author, date, isSecret, title, content,
                        status: finalStatus,
                        answer: answer,
                        answerDate: answer ? (currentQnas[idx].answerDate || new Date().toISOString().split('T')[0]) : null
                    };
                }
            } else {
                currentQnas.unshift({
                    id: 'qna_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
                    author, date, isSecret, title, content,
                    status: finalStatus,
                    answer: answer,
                    answerDate: answer ? new Date().toISOString().split('T')[0] : null
                });
            }

            renderAdminQnas();
            closeQnaModal();
        });
        saveQnaBtn.dataset.init = "true";
    }
}

window.openEditReviewAdmin = function(id) {
    const rev = currentReviews.find(r => r.id === id);
    if (!rev) return;
    document.getElementById('adminReviewId').value = rev.id;
    document.getElementById('adminReviewAuthor').value = rev.author || '';
    document.getElementById('adminReviewRating').value = String(rev.rating || 5);
    document.getElementById('adminReviewDate').value = rev.date || new Date().toISOString().split('T')[0];
    document.getElementById('adminReviewIsBest').checked = !!rev.isBest;
    document.getElementById('adminReviewContent').value = rev.content || '';
    document.getElementById('adminReviewReply').value = rev.adminReply || '';
    document.getElementById('adminReviewModalTitle').innerHTML = '<i class="fa-solid fa-comment-dots" style="color:#2ecc71;"></i> 상품후기 수정 / 답변 관리';
    document.getElementById('adminReviewModal').classList.add('active');
};

window.deleteReviewAdmin = function(id) {
    if (confirm('이 상품후기를 삭제하시겠습니까?')) {
        currentReviews = currentReviews.filter(r => r.id !== id);
        renderAdminReviews();
    }
};

window.openEditQnaAdmin = function(id) {
    const q = currentQnas.find(x => x.id === id);
    if (!q) return;
    document.getElementById('adminQnaId').value = q.id;
    document.getElementById('adminQnaAuthor').value = q.author || '';
    document.getElementById('adminQnaStatus').value = q.status || 'pending';
    document.getElementById('adminQnaDate').value = q.date || new Date().toISOString().split('T')[0];
    document.getElementById('adminQnaIsSecret').checked = !!q.isSecret;
    document.getElementById('adminQnaTitleInput').value = q.title || '';
    document.getElementById('adminQnaContent').value = q.content || '';
    document.getElementById('adminQnaAnswer').value = q.answer || '';
    document.getElementById('adminQnaModalTitle').innerHTML = '<i class="fa-solid fa-circle-question" style="color:#3498db;"></i> Q&A 답변 작성 및 수정';
    document.getElementById('adminQnaModal').classList.add('active');
};

window.deleteQnaAdmin = function(id) {
    if (confirm('이 Q&A 문의를 삭제하시겠습니까?')) {
        currentQnas = currentQnas.filter(q => q.id !== id);
        renderAdminQnas();
    }
};


async function fetchUsers() {
    const tBody = document.getElementById('userTableBody');
    if (!tBody) return;

    tBody.innerHTML = '<tr><td colspan="7" class="empty-state">회원 정보를 불러오는 중입니다...</td></tr>';

    const { data: users, error } = await db.from('users').select('*').order('created_at', { ascending: false });

    if (error) {
        console.warn('Users Table 에러:', error.message);
        tBody.innerHTML = `<tr><td colspan="7" class="empty-state" style="color:var(--danger)">
            <i class="fa-solid fa-triangle-exclamation" style="font-size:2rem;margin-bottom:10px;"></i><br>
            <b>'users'</b> 테이블을 불러올 수 없습니다. (${error.message})<br>
            <div style="font-size:0.8rem; background:#f9f9f9; padding:10px; margin-top:10px; text-align:left; border-radius:4px;">
                SQL Editor에서 다음을 실행하세요:<br>
                <code>CREATE TABLE users (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), institution_name text, manager_name text, phone text, email text, discount_rate int DEFAULT 0, memo text, created_at timestamp with time zone DEFAULT now());</code>
            </div>
        </td></tr>`;
        return;
    }

    if (!users || users.length === 0) {
        tBody.innerHTML = '<tr><td colspan="7" class="empty-state">등록된 관리 회원이 없습니다.</td></tr>';
        return;
    }

    tBody.innerHTML = '';
    users.forEach(u => {
        const tr = document.createElement('tr');
        const dateStr = u.created_at ? new Date(u.created_at).toLocaleDateString('ko-KR') : 'N/A';
        
        tr.innerHTML = `
            <td>${u.id.substring(0, 8)}</td>
            <td style="font-weight:600;">${u.institution_name || '미입력'}</td>
            <td>${u.manager_name || '-'}</td>
            <td>${u.phone || '-'}</td>
            <td style="color:var(--primary); font-weight:bold;">${u.discount_rate || 0}%</td>
            <td style="font-size:0.9rem; color:#666;">${dateStr}</td>
            <td>
                <button class="action-btn" onclick="editUser('${u.id}')" title="수정"><i class="fa-solid fa-pen"></i></button>
                <button class="action-btn delete" onclick="deleteUser('${u.id}', '${u.institution_name}')" title="삭제"><i class="fa-solid fa-trash"></i></button>
            </td>
        `;
        tBody.appendChild(tr);
    });
}

// User Modal Logic
function openUserModal(isEdit = false) {
    if (!isEdit) {
        userModalTitle.textContent = '새 회원 등록';
        editUserIdInput.value = '';
        userInstitutionInput.value = '';
        userManagerInput.value = '';
        userPhoneInput.value = '';
        userEmailInput.value = '';
        userDiscountInput.value = '0';
        userMemoInput.value = '';
    } else {
        userModalTitle.textContent = '회원 정보 수정';
    }
    saveUserMsg.textContent = '';
    saveUserBtn.disabled = false;
    saveUserBtn.textContent = '저장하기';
    userModal.style.display = 'flex';
}

function closeUserModal() { userModal.style.display = 'none'; }

if (addUserBtn) addUserBtn.addEventListener('click', () => openUserModal(false));
if (closeUserModalBtn) closeUserModalBtn.addEventListener('click', closeUserModal);
if (cancelUserModalBtn) cancelUserModalBtn.addEventListener('click', closeUserModal);

saveUserBtn.addEventListener('click', async () => {
    const payload = {
        institution_name: userInstitutionInput.value.trim(),
        manager_name: userManagerInput.value.trim(),
        phone: userPhoneInput.value.trim(),
        email: userEmailInput.value.trim(),
        discount_rate: parseInt(userDiscountInput.value) || 0,
        memo: userMemoInput.value.trim()
    };

    if (!payload.institution_name) {
        saveUserMsg.textContent = '기관명은 필수입니다.';
        return;
    }

    saveUserBtn.disabled = true;
    saveUserBtn.textContent = '저장 중...';

    const id = editUserIdInput.value;
    let error;

    if (id) {
        const { error: updateError } = await db.from('users').update(payload).eq('id', id);
        error = updateError;
    } else {
        const { error: insertError } = await db.from('users').insert([payload]);
        error = insertError;
    }

    if (error) {
        saveUserMsg.textContent = '저장 실패: ' + error.message;
        saveUserBtn.disabled = false;
        saveUserBtn.textContent = '저장하기';
    } else {
        closeUserModal();
        fetchUsers();
    }
});

window.editUser = async (id) => {
    const { data: u, error } = await db.from('users').select('*').eq('id', id).single();
    if (error) { alert("데이터 불러오기 실패"); return; }
    
    openUserModal(true);
    editUserIdInput.value = u.id;
    userInstitutionInput.value = u.institution_name || '';
    userManagerInput.value = u.manager_name || '';
    userPhoneInput.value = u.phone || '';
    userEmailInput.value = u.email || '';
    userDiscountInput.value = u.discount_rate || 0;
    userMemoInput.value = u.memo || '';
};

window.deleteUser = async (id, name) => {
    if (!loggedInUser || loggedInUser.role !== 'super_admin') {
        alert('최고관리자만 회원을 삭제할 수 있습니다.');
        return;
    }
    if (confirm(`"${name}" 회원을 삭제하시겠습니까?`)) {
        const { error } = await db.from('users').delete().eq('id', id);
        if (error) alert('삭제 실패: ' + error.message);
        else fetchUsers();
    }
};

// 8. [개선] 카테고리 전시 관리 (전체 카테고리 대응 및 UI 고도화)
// ------------------------------------------
// (SITE_CATEGORIES는 상단 전역으로 이동됨)

let currentSelectedSection = ''; // 현재 선택된 소분류 ID

function initCategoryDisplayTab() {
    const minorGrid = document.getElementById('minorCategoryGrid');
    const saveBtn = document.getElementById('saveDisplayBtn');
    const statusBox = document.getElementById('displaySectionStatus');
    const selectionName = document.getElementById('currentSelectionName');

    // (Static majorBtns event binding removed, now handled by renderMajorButtons)

    // 1. 대분류 렌더링 및 이벤트 바인딩 (순서 정렬 및 드래그 앤 드롭 지원)
    function renderMajorButtons() {
        const majorGrid = document.getElementById('majorCategoryGrid');
        if (!majorGrid) return;

        // 대분류 order 순서에 따른 오름차순 정렬
        const sortedKeys = Object.keys(SITE_CATEGORIES).sort((a, b) => 
            ((SITE_CATEGORIES[a] ? SITE_CATEGORIES[a].order : 0) || 0) - ((SITE_CATEGORIES[b] ? SITE_CATEGORIES[b].order : 0) || 0)
        );

        majorGrid.innerHTML = '';
        let firstKey = '';

        for (const key of sortedKeys) {
            if (!firstKey) firstKey = key;
            const major = SITE_CATEGORIES[key];
            if (!major) continue;

            const btn = document.createElement('button');
            btn.className = 'major-btn';
            btn.setAttribute('data-mkey', key);
            btn.innerHTML = `
                <i class="fa-solid fa-grip-vertical drag-handle" title="드래그하여 순서 변경"></i>
                <i class="fa-solid ${major.icon || 'fa-folder'}"></i>
                <span>${major.label}</span>
            `;
            btn.onclick = () => {
                document.querySelectorAll('.major-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                renderMinorCategories(key);
            };
            majorGrid.appendChild(btn);
        }

        // 초기 선택 (첫 번째 대분류)
        const firstBtn = majorGrid.querySelector('.major-btn');
        if (firstBtn) firstBtn.click();

        // SortableJS 드래그 앤 드롭 활성화
        if (typeof Sortable !== 'undefined') {
            new Sortable(majorGrid, {
                handle: '.drag-handle',
                animation: 150,
                ghostClass: 'sortable-ghost',
                onEnd: async function() {
                    const buttons = majorGrid.querySelectorAll('.major-btn');
                    buttons.forEach((btn, index) => {
                        const mKey = btn.getAttribute('data-mkey');
                        if (SITE_CATEGORIES[mKey]) {
                            SITE_CATEGORIES[mKey].order = index;
                        }
                    });
                    await saveSiteCategories();
                }
            });
        }
    }

    // 2. 소분류 렌더링 함수 (3단계 대응 - 대분류 단독 지정 포함)
    function renderMinorCategories(majorKey) {
        const major = SITE_CATEGORIES[majorKey];
        if (!major) return;

        let html = '';
        const defaultDisplayName = `[대분류 전체] ${major.label}`;
        const defaultCombinedId = majorKey;

        html += `
            <button class="minor-btn ${currentSelectedSection === defaultCombinedId ? 'active' : ''}" 
                    onclick="selectMinorCategory('${defaultCombinedId}', '${defaultDisplayName}')">
                ${defaultDisplayName}
            </button>
        `;

        if (major.middles) {
            for (const midKey in major.middles) {
                const middle = major.middles[midKey];
                if (!middle) continue;

                if (Array.isArray(middle.subs) && middle.subs.length > 0) {
                    middle.subs.forEach(sub => {
                        const displayName = `${middle.label} > ${sub.label}`;
                        const combinedId = `${midKey}-${sub.id}`;
                        html += `
                            <button class="minor-btn ${currentSelectedSection === combinedId ? 'active' : ''}" 
                                    onclick="selectMinorCategory('${combinedId}', '${displayName}')">
                                ${displayName}
                            </button>
                        `;
                    });
                } else {
                    const displayName = `[중분류] ${middle.label}`;
                    const combinedId = midKey;
                    html += `
                        <button class="minor-btn ${currentSelectedSection === combinedId ? 'active' : ''}" 
                                onclick="selectMinorCategory('${combinedId}', '${displayName}')">
                            ${displayName}
                        </button>
                    `;
                }
            }
        }
        
        minorGrid.innerHTML = html;
        selectMinorCategory(defaultCombinedId, defaultDisplayName);
    }

    // 3. 소분류 선택 함수 (전역 window 객체에 연결하여 onclick 대응)
    window.selectMinorCategory = (combinedId, name) => {
        currentSelectedSection = combinedId;
        
        // 버튼 스타일 업데이트
        document.querySelectorAll('.minor-btn').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('onclick').includes(`'${combinedId}'`));
        });

        // 상태창 업데이트
        statusBox.style.display = 'block';
        selectionName.innerText = name;

        // 체크박스 데이터 로드
        loadCategoryDisplay(combinedId);
    };

    // 4. 저장 버튼
    if(saveBtn && !saveBtn.dataset.init) {
        saveBtn.onclick = async () => {
            if(!currentSelectedSection) {
                alert('먼저 관리할 소분류(전시화면)를 선택해주세요.');
                return;
            }
            
            // 정렬 목록에서 순서대로 ID 추출
            const sortItems = document.querySelectorAll('#productSortList .sort-item');
            const selectedProducts = Array.from(sortItems).map(item => item.dataset.id);

            // [변경] localStorage 대신 Supabase site_configs 테이블에 저장
            const { error: displayError } = await db.from('site_configs').upsert({
                key: 'display_' + currentSelectedSection,
                value: selectedProducts
            });

            if (displayError) {
                alert('저장 실패: ' + displayError.message);
                return;
            }
            alert(`[${selectionName.innerText}] 화면 배치가 성공적으로 저장되었습니다.`);
        };
        saveBtn.dataset.init = "true";
    }

    // 초기 실행
    renderMajorButtons();
}

async function loadCategoryDisplay(sectionKey) {
    const sortList = document.getElementById('productSortList');
    if (!sortList) return;
    
    sortList.innerHTML = '<div style="color:#999; text-align:center; padding: 40px 0; width:100%;">로딩 중...</div>';

    // [변경] localStorage 대신 Supabase site_configs 테이블에서 로드
    const { data: configData, error } = await db.from('site_configs').select('value').eq('key', 'display_' + sectionKey).single();
    const selectedIds = configData ? configData.value : [];
    
    const checkboxes = document.querySelectorAll('.display-item-cb');
    checkboxes.forEach(cb => {
        cb.checked = selectedIds.includes(cb.value);
    });
    
    // 정렬 리스트 렌더링
    sortList.innerHTML = '';
    
    // selectedIds에 저장된 순서대로 정렬 리스트 아이템 노출
    selectedIds.forEach(id => {
        const p = globalProducts.find(prod => prod.id === id);
        if (!p) return;
        
        const sortItem = document.createElement('div');
        sortItem.className = 'sort-item';
        sortItem.dataset.id = p.id;
        sortItem.style.cssText = "display:flex; align-items:center; gap:10px; padding:10px; background:#fff; border:1px solid #ddd; border-radius:6px; cursor:grab; box-shadow:0 2px 5px rgba(0,0,0,0.02);";
        sortItem.innerHTML = `
            <i class="fa-solid fa-grip-vertical drag-handle" style="color:#aaa; cursor:grab;"></i>
            <span style="font-size:0.95rem; font-weight:600; color:#333; flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.name}</span>
            <button class="sort-remove-btn" type="button" style="color:#e74c3c; background:none; border:none; cursor:pointer;" onclick="removeProductFromSortList('${p.id}')"><i class="fa-solid fa-xmark"></i></button>
        `;
        sortList.appendChild(sortItem);
    });

    if (sortList.children.length === 0) {
        sortList.innerHTML = '<div style="color:#999; text-align:center; padding: 40px 0; width:100%;">왼쪽에서 상품을 선택하면 여기에 표시됩니다.</div>';
    }

    // SortableJS 인스턴스화
    if (typeof Sortable !== 'undefined') {
        Sortable.create(sortList, {
            handle: '.drag-handle',
            animation: 150
        });
    }
}

// ------------------------------------------
// 9. [신규] 카테고리 구성 관리 (3단계 계층 관리)
// ------------------------------------------

// 9-1. 데이터 로드 및 초기화
async function fetchCategories() {
    try {
        const { data, error } = await db.from('site_configs').select('value').eq('key', 'site_categories').single();
        if (error || !data) {
            console.log("No site_categories found or error fetching. Initializing with default.");
            SITE_CATEGORIES = DEFAULT_CATEGORIES;
            // 404 에러 등이 아닐 경우(데이터가 없을 경우)만 업서트 시도
            if (!data) {
                await db.from('site_configs').upsert({ key: 'site_categories', value: DEFAULT_CATEGORIES });
            }
        } else {
            SITE_CATEGORIES = data.value;
        }
    } catch (err) {
        console.error("fetchCategories Error:", err);
        SITE_CATEGORIES = DEFAULT_CATEGORIES;
    }
    // 데이터 유효성 최소 보장
    if (!SITE_CATEGORIES || typeof SITE_CATEGORIES !== 'object') {
        SITE_CATEGORIES = DEFAULT_CATEGORIES;
    }
    
    // [신규] 카테고리 필터 드롭다운 채우기
    populateCategoryFilter();
}

// 제품 관리 탭의 카테고리 필터 드롭다운 동적 생성
function populateCategoryFilter() {
    const filter = document.getElementById('categoryFilter');
    if (!filter) return;

    let html = '<option value="all">전체 카테고리</option>';
    html += '<option value="best_product">★ 베스트 상품</option>';

    for (const mKey in SITE_CATEGORIES) {
        const major = SITE_CATEGORIES[mKey];
        if (!major) continue;

        html += `<option value="${mKey}">[대분류] ${major.label}</option>`;
        if (!major.middles) continue;

        for (const midKey in major.middles) {
            const middle = major.middles[midKey];
            if (!middle) continue;

            html += `<option value="${midKey}">&nbsp;&nbsp;└ [중분류] ${middle.label}</option>`;
            if (!Array.isArray(middle.subs)) continue;

            middle.subs.forEach(sub => {
                html += `<option value="${sub.id}">&nbsp;&nbsp;&nbsp;&nbsp;└ [소분류] ${sub.label}</option>`;
            });
        }
    }
    filter.innerHTML = html;
}

// 9-2. 제품 등록 모달의 카테고리 드롭다운 갱신
function updateProductModalDropdown() {
    const select = document.getElementById('productCategory');
    if (!select) return;

    let html = '<option value="" disabled selected>기본 소속 카테고리 선택</option>';
    html += '<option value="best_product">★ 메인화면 베스트 상품</option>';
    
    for (const mKey in SITE_CATEGORIES) {
        const major = SITE_CATEGORIES[mKey];
        if (!major) continue;

        html += `<optgroup label="${major.label}">`;
        html += `<option value="${mKey}">[대분류 전체] ${major.label}</option>`;
        if (major.middles) {
            for (const midKey in major.middles) {
                const middle = major.middles[midKey];
                if (!middle) continue;

                if (Array.isArray(middle.subs) && middle.subs.length > 0) {
                    middle.subs.forEach(sub => {
                        html += `<option value="${sub.id}">${middle.label} > ${sub.label}</option>`;
                    });
                } else {
                    html += `<option value="${midKey}">[중분류] ${middle.label}</option>`;
                }
            }
        }
        html += `</optgroup>`;
    }
    select.innerHTML = html;
}

// 9-3. 카테고리 관리 탭 초기화
function initCategoryManageTab() {
    const saveBtn = document.getElementById('saveCategoryConfigBtn');
    const addMajorBtn = document.getElementById('addMajorBtn');

    if (saveBtn && !saveBtn.dataset.init) {
        saveBtn.onclick = async () => {
            saveBtn.disabled = true;
            saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 저장 중...';
            const { error } = await db.from('site_configs').upsert({ key: 'site_categories', value: SITE_CATEGORIES });
            if (error) alert("저장 실패: " + error.message);
            else alert("카테고리 구성이 성공적으로 저장되었습니다.");
            saveBtn.disabled = false;
            saveBtn.innerHTML = '<i class="fa-solid fa-save"></i> 설정 영구 저장';
        };
        saveBtn.dataset.init = "true";
    }

    if (addMajorBtn && !addMajorBtn.dataset.init) {
        addMajorBtn.onclick = () => {
            openCategoryModal('major', null, null, null, '새 대분류', 0, 'fa-folder');
        };
        addMajorBtn.dataset.init = "true";
    }

    // 모달 닫기 이벤트
    if (closeCategoryModalBtn) closeCategoryModalBtn.onclick = () => categoryModal.style.display = 'none';
    if (cancelCategoryModalBtn) cancelCategoryModalBtn.onclick = () => categoryModal.style.display = 'none';
    if (saveCategoryEditBtn) saveCategoryEditBtn.onclick = saveCategoryEdit;

    renderCategoryManagement();
}

// 9-3-1. 카테고리 모달 열기
function openCategoryModal(target, mKey, midKey, subId, label, order, icon = '') {
    editCatTarget.value = target;
    editCatMKey.value = mKey || '';
    editCatMidKey.value = midKey || '';
    editCatSubId.value = subId || '';
    editCatLabel.value = label || '';
    editCatOrder.value = order || 0;
    
    if (target === 'major') {
        majorIconGroup.style.display = 'block';
        editCatIcon.value = icon || 'fa-folder';
        categoryModalTitle.textContent = mKey ? '대분류 수정' : '새 대분류 추가';
    } else if (target === 'middle') {
        majorIconGroup.style.display = 'none';
        categoryModalTitle.textContent = midKey ? '중간분류 수정' : '새 중간분류 추가';
    } else {
        majorIconGroup.style.display = 'none';
        categoryModalTitle.textContent = subId ? '소분류 수정' : '새 소분류 추가';
    }
    
    categoryModal.style.display = 'flex';
}

// 카테고리 설정 DB에 동기화 저장하는 공통 함수
async function saveSiteCategories() {
    try {
        const { error } = await db.from('site_configs').upsert({ key: 'site_categories', value: SITE_CATEGORIES });
        if (error) {
            console.error('카테고리 변경 자동 저장 실패:', error);
            alert('변경 사항 저장 실패: ' + error.message);
        } else {
            console.log('카테고리 변경 사항 자동 저장 성공');
            populateCategoryFilter();
            updateProductModalDropdown();
        }
    } catch (err) {
        console.error('카테고리 저장 중 예외 발생:', err);
    }
}

// 9-3-2. 카테고리 모달 저장
async function saveCategoryEdit() {
    const target = editCatTarget.value;
    const mKey = editCatMKey.value;
    const midKey = editCatMidKey.value;
    const subId = editCatSubId.value;
    const label = editCatLabel.value.trim();
    const order = parseInt(editCatOrder.value) || 0;
    const icon = editCatIcon.value.trim();

    if (!label) {
        alert('명칭을 입력해주세요.');
        return;
    }

    if (target === 'major') {
        if (mKey) {
            // 수정
            SITE_CATEGORIES[mKey].label = label;
            SITE_CATEGORIES[mKey].order = order;
            SITE_CATEGORIES[mKey].icon = icon;
        } else {
            // 신규
            const newKey = 'cat_' + Date.now();
            SITE_CATEGORIES[newKey] = { label: label, order: order, icon: icon, middles: {} };
        }
    } else if (target === 'middle') {
        if (!SITE_CATEGORIES[mKey].middles) SITE_CATEGORIES[mKey].middles = {};
        if (midKey) {
            // 수정
            SITE_CATEGORIES[mKey].middles[midKey].label = label;
            SITE_CATEGORIES[mKey].middles[midKey].order = order;
        } else {
            // 신규
            const newMidKey = 'mid_' + Date.now();
            SITE_CATEGORIES[mKey].middles[newMidKey] = { label: label, order: order, subs: [] };
        }
    } else if (target === 'sub') {
        if (!SITE_CATEGORIES[mKey].middles[midKey].subs) SITE_CATEGORIES[mKey].middles[midKey].subs = [];
        if (subId) {
            // 수정
            const sub = SITE_CATEGORIES[mKey].middles[midKey].subs.find(s => s.id === subId);
            if (sub) {
                sub.label = label;
                sub.order = order;
            }
        } else {
            // 신규
            const newSubId = 'sub_' + Date.now();
            SITE_CATEGORIES[mKey].middles[midKey].subs.push({ id: newSubId, label: label, order: order });
        }
    }

    categoryModal.style.display = 'none';
    await saveSiteCategories();
    renderCategoryManagement();
}

// 9-4. 관리 UI 렌더링
function renderCategoryManagement() {
    const container = document.getElementById('categoryManageContainer');
    if (!container) return;

    if (Object.keys(SITE_CATEGORIES).length === 0) {
        container.innerHTML = '<div class="empty-state">등록된 카테고리가 없습니다.</div>';
        return;
    }

    container.innerHTML = '';
    
    // 대분류 정렬 및 렌더링
    const sortedMajors = Object.keys(SITE_CATEGORIES).sort((a, b) => 
        (SITE_CATEGORIES[a].order || 0) - (SITE_CATEGORIES[b].order || 0)
    );

    for (const mKey of sortedMajors) {
        const major = SITE_CATEGORIES[mKey];
        const card = document.createElement('div');
        card.className = 'major-card';
        card.setAttribute('data-mkey', mKey);
        
        let middlesHtml = '';
        
        // 중간분류 정렬
        const sortedMiddles = Object.keys(major.middles || {}).sort((a, b) => 
            ((major.middles[a] ? major.middles[a].order : 0) || 0) - ((major.middles[b] ? major.middles[b].order : 0) || 0)
        );

        for (const midKey of sortedMiddles) {
            const middle = major.middles[midKey];
            if (!middle || !Array.isArray(middle.subs)) continue;

            // 소분류 정렬
            const sortedSubs = [...middle.subs].sort((a, b) => 
                (a.order || 0) - (b.order || 0)
            );

            let subsHtml = sortedSubs.map(sub => `
                <span class="sub-badge" data-subid="${sub.id}">
                    <i class="fa-solid fa-grip-vertical drag-handle"></i>
                    <span class="cat-order-badge">${sub.order || 0}</span>
                    <span class="sub-label" onclick="editSubCategory('${mKey}', '${midKey}', '${sub.id}')" title="수정" style="cursor:pointer;">${sub.label}</span>
                    <i class="fa-solid fa-xmark" onclick="deleteSubCategory('${mKey}', '${midKey}', '${sub.id}')" title="삭제" style="margin-left:8px; cursor:pointer; color:#999;"></i>
                </span>
            `).join('');

            middlesHtml += `
                <div class="middle-item" data-midkey="${midKey}">
                    <div class="middle-header">
                        <h4>
                            <i class="fa-solid fa-grip-vertical drag-handle"></i>
                            <span class="cat-order-badge">${middle.order || 0}</span> 
                            <i class="fa-solid fa-chevron-right" style="font-size:0.8rem; opacity:0.5;"></i> ${middle.label}
                        </h4>
                        <div style="display:flex; gap:8px;">
                            <button class="add-mini-btn" onclick="addSubCategory('${mKey}', '${midKey}')"><i class="fa-solid fa-plus"></i> 소분류 추가</button>
                            <button class="action-btn edit" style="font-size:0.85rem; margin:0; color:#3498db;" onclick="editMiddleCategory('${mKey}', '${midKey}')" title="중간분류 수정"><i class="fa-solid fa-pen"></i></button>
                            <button class="action-btn delete" style="font-size:0.85rem; margin:0;" onclick="deleteMiddleCategory('${mKey}', '${midKey}')" title="삭제"><i class="fa-solid fa-trash"></i></button>
                        </div>
                    </div>
                    <div class="sub-list" data-mkey="${mKey}" data-midkey="${midKey}">
                        ${subsHtml}
                        ${middle.subs.length === 0 ? '<span style="color:#ccc; font-size:0.85rem; padding: 5px;">소분류 없음</span>' : ''}
                    </div>
                </div>
            `;
        }

        card.innerHTML = `
            <div class="major-card-header">
                <h3>
                    <i class="fa-solid fa-grip-vertical drag-handle"></i>
                    <span class="cat-order-badge" style="background:var(--admin-primary); color:#fff;">${major.order || 0}</span> 
                    <i class="fa-solid ${major.icon || 'fa-folder'}"></i> ${major.label}
                </h3>
                <div style="display:flex; gap:8px;">
                    <button class="add-mini-btn" style="color:var(--admin-primary); border-color:var(--admin-primary);" onclick="addMiddleCategory('${mKey}')"><i class="fa-solid fa-plus"></i> 중간분류 추가</button>
                    <button class="action-btn edit" style="margin:0; color:#3498db;" onclick="editMajorCategory('${mKey}')" title="대분류 수정"><i class="fa-solid fa-pen"></i></button>
                    <button class="action-btn delete" style="margin:0;" onclick="deleteMajorCategory('${mKey}')" title="삭제"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
            <div class="major-card-body" data-mkey="${mKey}">
                ${middlesHtml}
                ${Object.keys(major.middles || {}).length === 0 ? '<div style="color:#ccc; text-align:center; padding:30px; font-size:0.9rem;">중간분류가 없습니다.<br>상단의 버튼을 눌러 추가하세요.</div>' : ''}
            </div>
        `;
        container.appendChild(card);
    }

    // Sortable 초기화
    initSortableFeatures();
}

// SortableJS 바인딩 함수
function initSortableFeatures() {
    const container = document.getElementById('categoryManageContainer');
    if (!container || typeof Sortable === 'undefined') return;

    // 1. 대분류 드래그 앤 드롭
    new Sortable(container, {
        handle: '.major-card-header .drag-handle',
        animation: 150,
        ghostClass: 'sortable-ghost',
        onEnd: async function() {
            const cards = container.querySelectorAll('.major-card');
            const promises = [];
            cards.forEach((card, index) => {
                const mKey = card.getAttribute('data-mkey');
                if (SITE_CATEGORIES[mKey]) {
                    SITE_CATEGORIES[mKey].order = index;
                    card.querySelector('.major-card-header .cat-order-badge').textContent = index;
                }
            });
            await saveSiteCategories();
        }
    });

    // 2. 중간분류 드래그 앤 드롭
    container.querySelectorAll('.major-card-body').forEach(body => {
        new Sortable(body, {
            handle: '.middle-header .drag-handle',
            animation: 150,
            ghostClass: 'sortable-ghost',
            onEnd: async function() {
                const mKey = body.getAttribute('data-mkey');
                const items = body.querySelectorAll('.middle-item');
                items.forEach((item, index) => {
                    const midKey = item.getAttribute('data-midkey');
                    if (SITE_CATEGORIES[mKey].middles[midKey]) {
                        SITE_CATEGORIES[mKey].middles[midKey].order = index;
                        item.querySelector('.middle-header .cat-order-badge').textContent = index;
                    }
                });
                await saveSiteCategories();
            }
        });
    });

    // 3. 소분류 드래그 앤 드롭
    container.querySelectorAll('.sub-list').forEach(list => {
        new Sortable(list, {
            handle: '.drag-handle',
            animation: 150,
            ghostClass: 'sortable-ghost',
            onEnd: async function() {
                const mKey = list.getAttribute('data-mkey');
                const midKey = list.getAttribute('data-midkey');
                const badges = list.querySelectorAll('.sub-badge');
                
                const currentSubs = SITE_CATEGORIES[mKey].middles[midKey].subs;
                const newSubs = [];
                
                badges.forEach((badge, index) => {
                    const subId = badge.getAttribute('data-subid');
                    const sub = currentSubs.find(s => s.id === subId);
                    if (sub) {
                        sub.order = index;
                        badge.querySelector('.cat-order-badge').textContent = index;
                        newSubs.push(sub);
                    }
                });
                SITE_CATEGORIES[mKey].middles[midKey].subs = newSubs;
                await saveSiteCategories();
            }
        });
    });
}

// 9-5. 관리 기능 함수들 (전역 window 객체에 연결)
window.addMiddleCategory = (mKey) => {
    openCategoryModal('middle', mKey, null, null, '', 0);
};

window.deleteMiddleCategory = async (mKey, midKey) => {
    if (confirm(`중간분류 "${SITE_CATEGORIES[mKey].middles[midKey].label}"와 하위 소분류를 모두 삭제하시겠습니까?`)) {
        delete SITE_CATEGORIES[mKey].middles[midKey];
        await saveSiteCategories();
        renderCategoryManagement();
    }
};

window.addSubCategory = (mKey, midKey) => {
    openCategoryModal('sub', mKey, midKey, null, '', 0);
};

window.deleteSubCategory = async (mKey, midKey, subId) => {
    const middle = SITE_CATEGORIES[mKey].middles[midKey];
    const sub = middle.subs.find(s => s.id === subId);
    if (confirm(`소분류 "${sub.label}"을(를) 삭제하시겠습니까?`)) {
        middle.subs = middle.subs.filter(s => s.id !== subId);
        await saveSiteCategories();
        renderCategoryManagement();
    }
};

window.deleteMajorCategory = async (mKey) => {
    if (confirm(`대분류 "${SITE_CATEGORIES[mKey].label}"와 하위의 모든 분류를 삭제하시겠습니까?`)) {
        delete SITE_CATEGORIES[mKey];
        await saveSiteCategories();
        renderCategoryManagement();
    }
};

window.editMajorCategory = (mKey) => {
    const major = SITE_CATEGORIES[mKey];
    openCategoryModal('major', mKey, null, null, major.label, major.order || 0, major.icon || 'fa-folder');
};

window.editMiddleCategory = (mKey, midKey) => {
    const middle = SITE_CATEGORIES[mKey].middles[midKey];
    openCategoryModal('middle', mKey, midKey, null, middle.label, middle.order || 0);
};

window.editSubCategory = (mKey, midKey, subId) => {
    const sub = SITE_CATEGORIES[mKey].middles[midKey].subs.find(s => s.id === subId);
    openCategoryModal('sub', mKey, midKey, subId, sub.label, sub.order || 0);
};

// User Management - Sub Tab Switching
window.switchUserSubTab = function(type) {
    // 탭 버튼 스타일 업데이트
    document.querySelectorAll('.sub-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.type === type);
    });
    
    // 섹션 표시 업데이트
    document.querySelectorAll('.user-subtab-pane').forEach(pane => {
        pane.classList.toggle('active', pane.id === `user-subtab-${type}`);
    });

    // 데이터 로드
    if (type === 'institution') fetchUsers();
    else if (type === 'profile') fetchProfiles();
}

async function fetchProfiles() {
    const tBody = document.getElementById('profileTableBody');
    if (!tBody) return;

    tBody.innerHTML = '<tr><td colspan="7" class="empty-state">회원 정보를 불러오는 중입니다...</td></tr>';

    // profiles 테이블에서 데이터 가져오기
    const { data: profiles, error } = await db.from('profiles').select('*').order('updated_at', { ascending: false });

    if (error) {
        console.warn('Profiles Table 에러:', error.message);
        tBody.innerHTML = `<tr><td colspan="7" class="empty-state" style="color:var(--danger)">데이터를 불러올 수 없습니다. (${error.message})</td></tr>`;
        return;
    }

    if (!profiles || profiles.length === 0) {
        tBody.innerHTML = '<tr><td colspan="7" class="empty-state">가입된 회원이 없습니다.</td></tr>';
        return;
    }

    tBody.innerHTML = '';
    profiles.forEach(p => {
        const tr = document.createElement('tr');
        const dateStr = p.updated_at ? new Date(p.updated_at).toLocaleDateString('ko-KR') : '-';
        
        let roleBadge = '';
        if (p.role === 'super_admin') {
            roleBadge = '<span class="status-badge" style="background:#e74c3c; color:#fff; margin-left:5px; font-size:0.75rem;">최고관리자</span>';
        } else if (p.role === 'sub_admin') {
            roleBadge = '<span class="status-badge" style="background:#f39c12; color:#fff; margin-left:5px; font-size:0.75rem;">부관리자</span>';
        }

        const safeName = (p.full_name || '회원').replace(/'/g, "\\'");
        const isSuperAdmin = (loggedInUser && loggedInUser.role === 'super_admin');
        const deleteButtonHtml = isSuperAdmin 
            ? `<button class="action-btn delete" onclick="deleteProfile('${p.id}', '${safeName}')" title="삭제"><i class="fa-solid fa-user-slash"></i></button>`
            : '';
        const delegateButtonHtml = isSuperAdmin
            ? `<button class="action-btn delegate" onclick="delegateAdminRole('${p.id}', '${safeName}', '${p.role || ''}')" title="관리자 권한 위임"><i class="fa-solid fa-user-shield"></i></button>`
            : '';

        tr.innerHTML = `
            <td style="font-size:0.8rem; color:#999;">${p.id.substring(0, 8)}</td>
            <td style="font-weight:600;">${p.full_name || '회원'} ${roleBadge}</td>
            <td>${p.phone || '-'}</td>
            <td>${p.organization || '-'}</td>
            <td><span class="status-badge ${p.user_type === 'business' ? 'process' : ''}">${p.user_type === 'business' ? '기업/기관' : '개인'}</span></td>
            <td style="font-size:0.85rem; color:#666;">${dateStr}</td>
            <td>
                <button class="action-btn" onclick="openProfileEdit('${p.id}')" title="상세보기/수정"><i class="fa-solid fa-eye"></i></button>
                ${delegateButtonHtml}
                ${deleteButtonHtml}
            </td>
        `;
        tBody.appendChild(tr);
    });
}

window.deleteProfile = async (id, name) => {
    if (!loggedInUser || loggedInUser.role !== 'super_admin') {
        alert('최고관리자만 회원을 삭제할 수 있습니다.');
        return;
    }
    if (confirm(`"${name}" 회원을 관리 목록에서 제외(삭제)하시겠습니까?\n* 주의: Auth 계정 자체가 삭제되지는 않습니다.`)) {
        const { error } = await db.from('profiles').delete().eq('id', id);
        if (error) alert('삭제 실패: ' + error.message);
        else fetchProfiles();
    }
};

window.delegateAdminRole = async (userId, name, currentRole) => {
    if (!loggedInUser || loggedInUser.role !== 'super_admin') {
        alert('최고관리자만 권한을 위임할 수 있습니다.');
        return;
    }

    const roleMap = {
        '일반 유저': 'user',
        '부관리자': 'sub_admin',
        '최고관리자': 'super_admin'
    };

    const currentRoleName = currentRole === 'super_admin' ? '최고관리자' : (currentRole === 'sub_admin' ? '부관리자' : '일반 유저');
    const chosenRoleName = prompt(
        `"${name}" 회원의 권한을 변경하시겠습니까?\n\n변경할 권한명을 입력해 주세요: [일반 유저, 부관리자, 최고관리자]\n(현재 권한: ${currentRoleName})`
    );

    if (chosenRoleName === null) return; // 취소 버튼

    const trimmed = chosenRoleName.trim();
    if (!roleMap.hasOwnProperty(trimmed)) {
        alert('올바른 권한명을 입력해 주세요 (일반 유저, 부관리자, 최고관리자).');
        return;
    }

    const targetRole = roleMap[trimmed];
    const roleValue = targetRole === 'user' ? null : targetRole;

    if (confirm(`"${name}" 회원의 권한을 [${trimmed}] 권한으로 변경하시겠습니까?`)) {
        const { error } = await db
            .from('profiles')
            .update({ role: roleValue })
            .eq('id', userId);

        if (error) {
            alert('권한 위임 실패: ' + error.message);
        } else {
            alert('권한이 성공적으로 위임되었습니다.');
            fetchProfiles();
        }
    }
};

// 시스템 초기화는 상단의 DOMContentLoaded 리스너에서 수행됩니다.

window.openPageManage = function(productId) {
    if (typeof switchAdminTab === 'function') {
        switchAdminTab('tab-page-manage');
    } else {
        document.querySelectorAll('.nav-item').forEach(nav => nav.classList.remove('active'));
        document.querySelectorAll('.tab-pane').forEach(tab => tab.classList.remove('active'));
        document.getElementById('tab-page-manage').classList.add('active');
        if (typeof initPageManageTab === 'function') initPageManageTab();
    }
    
    const targetSelect = document.getElementById('targetPageId');
    if(targetSelect) {
        const majorFilter = document.getElementById('pageMajorFilter');
        if (majorFilter) {
            majorFilter.value = 'all';
            majorFilter.dispatchEvent(new Event('change'));
        }
        setTimeout(() => {
            targetSelect.value = productId;
            targetSelect.dispatchEvent(new Event('change'));
        }, 100);
    }
};

window.toggleProductDisplay = async function(productId, configKey, isChecked) {
    if (!configKey || configKey === 'null') {
        alert("이 제품의 카테고리 정보가 올바르지 않아 전시 설정을 변경할 수 없습니다.");
        return;
    }

    if (!globalDisplayConfigs[configKey]) {
        globalDisplayConfigs[configKey] = [];
    }

    if (isChecked) {
        if (!globalDisplayConfigs[configKey].includes(productId)) {
            globalDisplayConfigs[configKey].push(productId);
        }
    } else {
        globalDisplayConfigs[configKey] = globalDisplayConfigs[configKey].filter(id => id !== productId);
    }

    const { error } = await db.from('site_configs').upsert({
        key: configKey,
        value: globalDisplayConfigs[configKey]
    });

    if (error) {
        alert('전시 설정 저장 실패: ' + error.message);
        // 상태 롤백
        if (event && event.target) {
            event.target.checked = !isChecked;
        }
        if (isChecked) {
            globalDisplayConfigs[configKey] = globalDisplayConfigs[configKey].filter(id => id !== productId);
        } else {
            globalDisplayConfigs[configKey].push(productId);
        }
    } else {
        // 전시 상태 변경 성공 시, 순서 표시 인풋을 반영하기 위해 테이블을 즉각 새로고침
        fetchProducts(true);
    }
};

window.changeProductDisplayOrder = async function(productId, configKey, newOrderVal, inputElem) {
    if (!configKey || configKey === 'null') return;
    
    let targetIndex = parseInt(newOrderVal) - 1;
    if (isNaN(targetIndex) || targetIndex < 0) {
        alert('올바른 순서 번호를 입력해주세요.');
        if (inputElem) {
            const currentIdx = globalDisplayConfigs[configKey].indexOf(productId) + 1;
            inputElem.value = currentIdx;
        }
        return;
    }
    
    let arr = globalDisplayConfigs[configKey] || [];
    const currentIdx = arr.indexOf(productId);
    if (currentIdx === -1) return; // 전시 중이 아님
    
    if (targetIndex >= arr.length) targetIndex = arr.length - 1;
    
    // 배열 내 위치 재배정 (원래 위치에서 빼고 새로운 위치에 주입)
    arr.splice(currentIdx, 1);
    arr.splice(targetIndex, 0, productId);
    
    globalDisplayConfigs[configKey] = arr;
    
    // DB 업데이트
    const { error } = await db.from('site_configs').upsert({
        key: configKey,
        value: arr
    });
    
    if (error) {
        alert('순서 저장 실패: ' + error.message);
    }
    
    // 테이블 다시 그리기 (다른 상품들의 순서도 자동 동기화 갱신)
    fetchProducts(true);
};

// ==========================================
// 전화 발주 관리 기능
// ==========================================
let globalPhoneOrders = [];

// 1. 전화 발주 목록 조회
window.fetchPhoneOrders = async function() {
    const tableBody = document.getElementById('phoneOrderTableBody');
    if (!tableBody) return;

    tableBody.innerHTML = '<tr><td colspan="8" class="empty-state">데이터를 불러오는 중입니다...</td></tr>';

    // orders 테이블에서 customer_name이 [전화]% 인 데이터 필터링하여 조회
    const { data: orders, error } = await db
        .from('orders')
        .select('*')
        .like('customer_name', '[전화]%')
        .order('created_at', { ascending: false });

    if (error) {
        console.error('전화 발주 로드 에러:', error);
        tableBody.innerHTML = `<tr><td colspan="8" class="empty-state" style="color:var(--danger)">전화 발주 내역을 불러올 수 없습니다. (${error.message})</td></tr>`;
        return;
    }

    globalPhoneOrders = orders || [];

    if (globalPhoneOrders.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="8" class="empty-state">등록된 전화 발주 내역이 없습니다.</td></tr>';
        return;
    }

    tableBody.innerHTML = '';
    globalPhoneOrders.forEach(o => {
        const tr = document.createElement('tr');
        const createdAt = o.created_at ? new Date(o.created_at) : new Date();
        const dateStr = createdAt.toLocaleString('ko-KR');
        const finalPrice = Number(o.total_price) || 0;

        // customer_name 파싱 [전화] 고객명||담당자||메모||파일URL
        let customerName = '익명';
        let managerName = '-';
        let memo = '-';
        let fileLinkHtml = '';
        if (o.customer_name) {
            const parts = o.customer_name.split('||');
            customerName = parts[0].replace('[전화] ', '');
            if (parts.length > 1) managerName = parts[1];
            if (parts.length > 2) memo = parts[2];
            if (parts.length > 3 && parts[3]) {
                const fileUrl = parts[3];
                fileLinkHtml = `<a href="${fileUrl}" target="_blank" style="color: #2980b9; margin-left: 8px; font-size: 0.95rem;" title="첨부파일 보기"><i class="fa-solid fa-paperclip"></i></a>`;
            }
        }

        tr.innerHTML = `
            <td style="font-size:0.9rem; color:#666;">${dateStr}</td>
            <td style="font-weight:600;">${customerName}</td>
            <td>${o.customer_phone || '-'}</td>
            <td style="font-weight:600; color:#2c3e50;">${o.product_name || '-'}</td>
            <td>${o.quantity || 1}개</td>
            <td style="font-weight:600; color:#e74c3c;">${finalPrice.toLocaleString()}원</td>
            <td style="font-weight:500;">${managerName}</td>
            <td style="font-size:0.85rem; color:#666; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${memo}">${memo}${fileLinkHtml}</td>
        `;
        tableBody.appendChild(tr);
    });
};

// 2. 전화 발주 등록 모달 제어
document.addEventListener('DOMContentLoaded', () => {
    const phoneOrderModal = document.getElementById('phoneOrderModal');
    const addPhoneOrderBtn = document.getElementById('addPhoneOrderBtn');
    const closePhoneOrderModalBtn = document.getElementById('closePhoneOrderModalBtn');
    const cancelPhoneOrderModalBtn = document.getElementById('cancelPhoneOrderModalBtn');
    const savePhoneOrderBtn = document.getElementById('savePhoneOrderBtn');

    const selectProduct = document.getElementById('phoneOrderProduct');
    const originalPriceInput = document.getElementById('phoneOrderOriginalPrice');
    const qtyInput = document.getElementById('phoneOrderQuantity');
    const discountPriceInput = document.getElementById('phoneOrderDiscountPrice');
    const totalPriceInput = document.getElementById('phoneOrderTotalPrice');

    const customerNameInput = document.getElementById('phoneOrderCustomerName');
    const customerPhoneInput = document.getElementById('phoneOrderCustomerPhone');
    const managerNameInput = document.getElementById('phoneOrderManagerName');
    const memoInput = document.getElementById('phoneOrderMemo');
    const fileInput = document.getElementById('phoneOrderFile');
    const msgDiv = document.getElementById('savePhoneOrderMsg');

    if (addPhoneOrderBtn) {
        addPhoneOrderBtn.addEventListener('click', async () => {
            msgDiv.textContent = '';
            
            // 제품 목록 동적 바인딩
            if (!globalProducts || globalProducts.length === 0) {
                if (typeof fetchProducts === 'function') {
                    await fetchProducts();
                }
            }

            selectProduct.innerHTML = '<option value="">제품을 선택해 주세요</option>';
            globalProducts.forEach(p => {
                const opt = document.createElement('option');
                opt.value = p.id;
                const cleanName = cleanHTMLAttr(p.name);
                opt.textContent = cleanName;
                // 정상 가격이 숫자 형태인지 또는 '전화문의' 인지 파싱
                opt.dataset.price = p.price;
                opt.dataset.name = cleanName;
                selectProduct.appendChild(opt);
            });

            // 폼 초기화
            originalPriceInput.value = '';
            qtyInput.value = 1;
            discountPriceInput.value = '';
            totalPriceInput.value = '0원';
            customerNameInput.value = '';
            customerPhoneInput.value = '';
            
            // 로그인한 관리자 성함 자동 채우기 및 읽기전용 처리
            const adminName = (loggedInUser && loggedInUser.full_name) 
                ? loggedInUser.full_name 
                : ((loggedInUser && loggedInUser.email) ? loggedInUser.email.split('@')[0] : '관리자');

            managerNameInput.value = adminName;
            managerNameInput.readOnly = true;
            managerNameInput.style.backgroundColor = '#f1f3f5';

            memoInput.value = '';
            if (fileInput) fileInput.value = '';

            phoneOrderModal.style.display = 'flex';
        });
    }

    if (closePhoneOrderModalBtn) closePhoneOrderModalBtn.addEventListener('click', () => phoneOrderModal.style.display = 'none');
    if (cancelPhoneOrderModalBtn) cancelPhoneOrderModalBtn.addEventListener('click', () => phoneOrderModal.style.display = 'none');

    // 제품 선택 변경 시 정상 가격 바인딩 및 할인 가격 기본값 입력
    if (selectProduct) {
        selectProduct.addEventListener('change', () => {
            const selectedOpt = selectProduct.options[selectProduct.selectedIndex];
            if (!selectedOpt || !selectedOpt.value) {
                originalPriceInput.value = '';
                discountPriceInput.value = '';
                calculatePhoneOrderTotal();
                return;
            }

            const rawPrice = selectedOpt.dataset.price || '전화문의';
            originalPriceInput.value = rawPrice;

            // 가격 숫자로 변환 시도
            const numericPrice = parseInt(rawPrice.replace(/[^0-9]/g, ''));
            if (!isNaN(numericPrice)) {
                discountPriceInput.value = numericPrice; // 기본 할인가 = 정상가
            } else {
                discountPriceInput.value = '';
            }
            calculatePhoneOrderTotal();
        });
    }

    // 수량 및 할인 단가 변경 시 최종 결제 금액 계산
    if (qtyInput) qtyInput.addEventListener('input', calculatePhoneOrderTotal);
    if (discountPriceInput) discountPriceInput.addEventListener('input', calculatePhoneOrderTotal);

    function calculatePhoneOrderTotal() {
        const qty = parseInt(qtyInput.value) || 0;
        const discountPrice = parseInt(discountPriceInput.value) || 0;
        const total = qty * discountPrice;
        totalPriceInput.value = total.toLocaleString() + '원';
    }

    // 전화 발주 등록 제출
    if (savePhoneOrderBtn) {
        savePhoneOrderBtn.addEventListener('click', async () => {
            const pid = selectProduct.value;
            const qty = parseInt(qtyInput.value) || 0;
            const discountPrice = parseInt(discountPriceInput.value);
            const customerName = customerNameInput.value.trim();
            const customerPhone = customerPhoneInput.value.trim();
            const managerName = managerNameInput.value.trim();
            const memo = memoInput.value.trim();

            if (!pid) {
                msgDiv.textContent = '발주 제품을 선택해 주세요.'; return;
            }
            if (qty <= 0) {
                msgDiv.textContent = '수량을 1개 이상 입력해 주세요.'; return;
            }
            if (isNaN(discountPrice) || discountPrice < 0) {
                msgDiv.textContent = '올바른 할인 적용 단가를 입력해 주세요.'; return;
            }
            if (!customerName) {
                msgDiv.textContent = '발주처 / 고객명을 입력해 주세요.'; return;
            }
            if (!managerName) {
                msgDiv.textContent = '등록 담당자 성함을 입력해 주세요.'; return;
            }

            savePhoneOrderBtn.textContent = '등록 중...';
            savePhoneOrderBtn.disabled = true;

            const selectedOpt = selectProduct.options[selectProduct.selectedIndex];
            const prodName = selectedOpt.dataset.name;
            const originalPriceStr = selectedOpt.dataset.price || '전화문의';
            const totalPrice = qty * discountPrice;

            try {
                // 0. 파일 업로드 처리
                let uploadedFileUrl = '';
                const file = fileInput && fileInput.files[0];
                if (file) {
                    savePhoneOrderBtn.textContent = '파일 업로드 중...';
                    const ext = file.name.split('.').pop();
                    const filePath = `log-files/${pid}_${Date.now()}.${ext}`;
                    
                    const { error: uploadError } = await db.storage.from('product-images').upload(filePath, file);
                    if (uploadError) {
                        msgDiv.textContent = '파일 업로드 실패: ' + uploadError.message;
                        savePhoneOrderBtn.textContent = '발주 등록하기';
                        savePhoneOrderBtn.disabled = false;
                        return;
                    }
                    
                    const { data: { publicUrl } } = db.storage.from('product-images').getPublicUrl(filePath);
                    uploadedFileUrl = publicUrl;
                }

                // 1. 재고 출고 처리 (inventory_logs insert)
                // 트리거에 의해 products 테이블 stock은 자동 차감됨
                let reasonStr = `[${prodName}] 전화 발주 출고 (정상가: ${originalPriceStr}, 할인가: ${discountPrice.toLocaleString()}원) ${memo ? '- ' + memo : ''}`;
                if (uploadedFileUrl) {
                    reasonStr += `||파일:${uploadedFileUrl}`;
                }
                
                const { error: logError } = await db.from('inventory_logs').insert([{
                    product_id: pid,
                    change_amount: -qty, // 출고는 음수
                    reason: reasonStr,
                    manager_name: managerName
                }]);

                if (logError) throw logError;

                // 2. 주문 등록 처리 (orders insert - 정규화 컬럼 우선 + 레거시 스키마 폴백)
                const dbCustomerName = `[전화] ${customerName}||${managerName}||${memo}||${uploadedFileUrl}`;
                const legacyPhoneOrder = {
                    customer_name: dbCustomerName,
                    customer_phone: customerPhone,
                    product_name: prodName,
                    quantity: qty,
                    total_price: totalPrice,
                    status: 'completed'
                };
                const normalizedPhoneOrder = {
                    ...legacyPhoneOrder,
                    recipient_name: customerName,
                    recipient_phone: customerPhone || null,
                    payment_method: 'PHONE',
                    items: [{ id: pid || null, name: prodName, qty: qty, price: discountPrice }],
                    raw_total_price: totalPrice,
                    customer_memo: memo || null
                };
                let { error: orderError } = await db.from('orders').insert([normalizedPhoneOrder]);
                if (orderError) {
                    const code = String(orderError.code || '');
                    const msg = String(orderError.message || '').toLowerCase();
                    if (code === 'PGRST204' || code === '42703' || msg.includes('schema cache') || msg.includes('does not exist')) {
                        const retryRes = await db.from('orders').insert([legacyPhoneOrder]);
                        orderError = retryRes.error;
                    }
                }

                if (orderError) throw orderError;

                alert('전화 발주가 성공적으로 등록되었습니다.');
                phoneOrderModal.style.display = 'none';

                // 목록 갱신
                fetchPhoneOrders();
                if (typeof fetchProducts === 'function') fetchProducts(); // 재고 갱신 반영을 위해

            } catch (err) {
                console.error('전화 발주 등록 오류:', err);
                msgDiv.textContent = '등록 실패: ' + err.message;
            } finally {
                savePhoneOrderBtn.textContent = '발주 등록하기';
                savePhoneOrderBtn.disabled = false;
            }
        });
    }

    // 엑셀 다운로드 리스너
    const downloadPhoneExcelBtn = document.getElementById('downloadPhoneOrderExcelBtn');
    if (downloadPhoneExcelBtn) {
        downloadPhoneExcelBtn.addEventListener('click', () => {
            if (globalPhoneOrders.length === 0) {
                alert("다운로드할 전화 발주 데이터가 없습니다.");
                return;
            }

            const excelData = globalPhoneOrders.map(o => {
                let customerName = '익명';
                let managerName = '-';
                let memo = '-';
                let fileUrl = '없음';
                if (o.customer_name) {
                    const parts = o.customer_name.split('||');
                    customerName = parts[0].replace('[전화] ', '');
                    if (parts.length > 1) managerName = parts[1];
                    if (parts.length > 2) memo = parts[2];
                    if (parts.length > 3 && parts[3]) fileUrl = parts[3];
                }

                return {
                    "발주 일자 (KST)": new Date(o.created_at).toLocaleString('ko-KR'),
                    "발주처/고객명": customerName,
                    "연락처": o.customer_phone || "미입력",
                    "발주 상품명": o.product_name,
                    "수량": o.quantity,
                    "최종 발주 금액": o.total_price,
                    "등록 담당자": managerName,
                    "메모/비고": memo,
                    "첨부파일 URL": fileUrl
                };
            });

            const worksheet = XLSX.utils.json_to_sheet(excelData);
            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, "전화발주내역");

            const todayStr = new Date().toISOString().split('T')[0];
            XLSX.writeFile(workbook, `SG_LIMU_전화발주내역_${todayStr}.xlsx`);
        });
    }

    // ==========================================================
    // [신규] 홈페이지 주문/배송 관리 기능 구현
    // ==========================================================
    let globalHomepageOrders = [];

    // 1. 주문 데이터 로드 및 렌더링
    async function fetchHomepageOrders(isSilent = false) {
        const tableBody = document.getElementById('homepageOrderTableBody');
        if (!tableBody) return;

        if (!isSilent) {
            tableBody.innerHTML = '<tr><td colspan="10" class="empty-state">데이터를 불러오는 중입니다...</td></tr>';
        }

        const { data: orders, error } = await db.from('orders').select('*').order('created_at', { ascending: false });

        if (error) {
            console.error('Homepage Orders 로드 에러:', error.message);
            tableBody.innerHTML = `<tr><td colspan="9" class="empty-state" style="color:var(--danger)">
                <i class="fa-solid fa-triangle-exclamation" style="font-size:1.5rem;margin-bottom:10px;"></i><br>
                주문 목록을 불러올 수 없습니다. (${error.message})
            </td></tr>`;
            return;
        }

        globalHomepageOrders = orders || [];
        applyHomepageOrderFilters();
    }

    // 2. 검색 및 필터 적용
    function applyHomepageOrderFilters() {
        const statusFilter = document.getElementById('homepageOrderStatusFilter');
        const receiptFilter = document.getElementById('homepageOrderReceiptFilter');
        const searchInput = document.getElementById('homepageOrderSearchInput');
        const tableBody = document.getElementById('homepageOrderTableBody');
        if (!tableBody) return;

        const selectedStatus = statusFilter ? statusFilter.value : 'all';
        const selectedReceipt = receiptFilter ? receiptFilter.value : 'all';
        const query = searchInput ? searchInput.value.toLowerCase().trim() : '';

        let filtered = globalHomepageOrders.filter(order => {
            const status = order.status || 'pending';
            if (selectedStatus !== 'all' && status !== selectedStatus) {
                return false;
            }

            const meta = parseHomepageOrderMetadata(order);
            if (selectedReceipt !== 'all') {
                if (selectedReceipt === 'pending') {
                    if (meta.receiptType === 'none' || meta.receiptStatus !== 'pending') return false;
                } else if (selectedReceipt === 'issued') {
                    if (meta.receiptType === 'none' || meta.receiptStatus !== 'issued') return false;
                } else if (selectedReceipt === 'tax_invoice' || selectedReceipt === 'cash_receipt') {
                    if (meta.receiptType !== selectedReceipt) return false;
                }
            }

            const customerName = order.customer_name ? order.customer_name.toLowerCase() : '';
            const customerPhone = order.customer_phone ? order.customer_phone.toLowerCase() : '';
            const productName = order.product_name ? order.product_name.toLowerCase() : '';
            const orderId = order.id ? order.id.toString().toLowerCase() : '';
            const orderAddr = (meta.address || '').toLowerCase();
            const orderOrg = (meta.org || '').toLowerCase();
            const orderEmail = (meta.email || '').toLowerCase();
            const recipName = (meta.recipientName || '').toLowerCase();
            const recipPhone = (meta.recipientPhone || '').toLowerCase();
            const rcptBiz = (meta.receiptBizNumber || '').toLowerCase();
            const rcptComp = (meta.receiptCompanyName || '').toLowerCase();
            const rcptKo = meta.receiptType === 'tax_invoice'
                ? `세금계산서 ${meta.receiptStatus === 'issued' ? '발행완료' : '발행대기'}`
                : (meta.receiptType === 'cash_receipt' ? `현금영수증 ${meta.receiptStatus === 'issued' ? '발행완료' : '발행대기'}` : '');

            // 검색에서 결제수단 한글 검색 지원 (정규화 컬럼 우선, 레거시 폴백)
            let payMethodNameKo = '';
            const rawMethod = meta.payMethodCode;
            if (rawMethod === 'CARD') payMethodNameKo = '카드 신용카드';
            else if (rawMethod === 'BANK') payMethodNameKo = '계좌이체 실시간계좌';
            else if (rawMethod === 'DIRECT_BANK') payMethodNameKo = '무통장 무통장입금';
            else if (rawMethod === 'POINT') payMethodNameKo = '포인트 전액결제';

            const queryMatch = customerName.includes(query) || 
                               customerPhone.includes(query) || 
                               productName.includes(query) ||
                               orderId.includes(query) ||
                               orderAddr.includes(query) ||
                               orderOrg.includes(query) ||
                               orderEmail.includes(query) ||
                               recipName.includes(query) ||
                               recipPhone.includes(query) ||
                               rcptBiz.includes(query) ||
                               rcptComp.includes(query) ||
                               rcptKo.includes(query) ||
                               payMethodNameKo.includes(query);

            return queryMatch;
        });

        if (filtered.length === 0) {
            tableBody.innerHTML = '<tr><td colspan="10" class="empty-state">조회된 주문 내역이 없습니다.</td></tr>';
            return;
        }

        tableBody.innerHTML = '';
        filtered.forEach(order => {
            const tr = document.createElement('tr');
            
            const displayId = order.id ? order.id.toString().substring(0,8).toUpperCase() : 'N/A';
            const fullId = order.id || '';

            let displayName = '익명';
            let isPhoneOrder = false;
            let payMethodLabel = '';
            let payMethodBadge = '';
            const metaForRow = parseHomepageOrderMetadata(order);

            if (order.customer_name && order.customer_name.startsWith('[전화] ')) {
                isPhoneOrder = true;
                displayName = order.customer_name.split('||')[0];
            } else {
                displayName = metaForRow.buyerName || '익명';
                const method = metaForRow.payMethodCode;
                if (method === 'CARD') payMethodLabel = '카드';
                else if (method === 'BANK') payMethodLabel = '계좌이체';
                else if (method === 'DIRECT_BANK') payMethodLabel = '무통장';
                else if (method === 'POINT') payMethodLabel = '포인트';
            }

            const recipientDiffBadge = metaForRow.isDifferentRecipient
                ? `<div style="font-size:0.74rem; color:#0369a1; margin-top:2px;"><i class="fa-solid fa-people-arrows"></i> 수령: ${escapeOrderHtml(metaForRow.recipientName)}</div>`
                : '';

            if (payMethodLabel) {
                let badgeBg = '#e0e0e0';
                let badgeColor = '#333';
                if (payMethodLabel === '카드') {
                    badgeBg = '#e8f0fe';
                    badgeColor = '#1a73e8';
                } else if (payMethodLabel === '계좌이체') {
                    badgeBg = '#f3e5f5';
                    badgeColor = '#8e24aa';
                } else if (payMethodLabel === '무통장') {
                    badgeBg = '#fff3e0';
                    badgeColor = '#fb8c00';
                } else if (payMethodLabel === '포인트') {
                    badgeBg = '#e8f5e9';
                    badgeColor = '#2e7d32';
                }
                payMethodBadge = `<span style="font-size:0.75rem; background:${badgeBg}; color:${badgeColor}; padding:2px 4px; border-radius:3px; font-weight:bold; margin-left:5px;">${payMethodLabel}</span>`;
            }

            const createdAt = order.created_at ? new Date(order.created_at) : new Date();
            const dateStr = createdAt.toLocaleString('ko-KR');

            const price = Number(order.total_price) || 0;

            const status = order.status || 'pending';
            let statusBadge = '';
            if (status === 'pending') {
                statusBadge = '<span class="status-badge" style="background:#ffebee; color:#c62828; padding:4px 8px; border-radius:4px; font-weight:bold; font-size:0.8rem;">결제대기</span>';
            } else if (status === '준비중') {
                statusBadge = '<span class="status-badge" style="background:#e8f5e9; color:#2e7d32; padding:4px 8px; border-radius:4px; font-weight:bold; font-size:0.8rem;">배송준비</span>';
            } else if (status === '배송중') {
                statusBadge = '<span class="status-badge" style="background:#e3f2fd; color:#1565c0; padding:4px 8px; border-radius:4px; font-weight:bold; font-size:0.8rem;">배송중</span>';
            } else if (status === '배송완료') {
                statusBadge = '<span class="status-badge" style="background:#f1f8e9; color:#558b2f; padding:4px 8px; border-radius:4px; font-weight:bold; font-size:0.8rem;">배송완료</span>';
            } else if (status === '취소') {
                statusBadge = '<span class="status-badge" style="background:#efebe9; color:#4e342e; padding:4px 8px; border-radius:4px; font-weight:bold; font-size:0.8rem;">주문취소</span>';
            } else {
                statusBadge = `<span class="status-badge" style="background:#eceff1; color:#37474f; padding:4px 8px; border-radius:4px; font-weight:bold; font-size:0.8rem;">${status}</span>`;
            }

            const selectHtml = `
                <select class="form-control" style="width:145px; height:32px; font-size:0.85rem; padding: 2px 25px 2px 8px;" onchange="updateHomepageOrderStatus('${order.id}', this.value)">
                    <option value="pending" ${status === 'pending' ? 'selected' : ''}>결제대기</option>
                    <option value="준비중" ${status === '준비중' ? 'selected' : ''}>배송준비중</option>
                    <option value="배송중" ${status === '배송중' ? 'selected' : ''}>배송중</option>
                    <option value="배송완료" ${status === '배송완료' ? 'selected' : ''}>배송완료</option>
                    <option value="취소" ${status === '취소' ? 'selected' : ''}>주문취소</option>
                </select>
            `;

            const courier = order.delivery_company || '';
            const courierSelectHtml = `
                <select class="form-control" style="width:100%; height:30px; font-size:0.8rem; padding: 2px 5px;" onchange="updateHomepageOrderCourier('${order.id}', this.value)">
                    <option value="" ${courier === '' ? 'selected' : ''}>택배사 선택</option>
                    <option value="CJ대한통운" ${courier === 'CJ대한통운' ? 'selected' : ''}>CJ대한통운</option>
                    <option value="우체국택배" ${courier === '우체국택배' ? 'selected' : ''}>우체국택배</option>
                    <option value="한진택배" ${courier === '한진택배' ? 'selected' : ''}>한진택배</option>
                    <option value="롯데택배" ${courier === '롯데택배' ? 'selected' : ''}>롯데택배</option>
                    <option value="로젠택배" ${courier === '로젠택배' ? 'selected' : ''}>로젠택배</option>
                    <option value="경동택배" ${courier === '경동택배' ? 'selected' : ''}>경동택배</option>
                    <option value="대신택배" ${courier === '대신택배' ? 'selected' : ''}>대신택배</option>
                    <option value="기타" ${courier === '기타' ? 'selected' : ''}>기타</option>
                </select>
            `;

            const trackingInputHtml = `
                <input type="text" class="form-control" style="width:100%; height:30px; font-size:0.8rem; padding:2px 5px;" 
                       value="${order.tracking_number || ''}" placeholder="운송장 입력" 
                       onchange="updateHomepageOrderTracking('${order.id}', this.value)">
            `;

            let orderTid = order.tid || null;
            if (!orderTid && order.customer_name && order.customer_name.includes('||TID:')) {
                const m = order.customer_name.match(/\|\|TID:([^|]+)/);
                if (m) orderTid = m[1];
            }

            window.adminOrdersMap = window.adminOrdersMap || {};
            window.adminOrdersMap[order.id] = order;

            const isPaid = order.status !== 'pending' && order.status !== '결제대기' && order.status !== 'cancel' && order.status !== '취소';
            const isOnlinePay = order.customer_name && (order.customer_name.includes('||CARD||') || order.customer_name.includes('||BANK||'));

            let receiptBtnHtml = '';
            if (orderTid || isPaid || isOnlinePay) {
                receiptBtnHtml = `<button class="minor-btn" onclick="if(window.openOrderReceiptModal) window.openOrderReceiptModal(window.adminOrdersMap['${order.id}']); else openNicepayReceipt('${orderTid || ''}', '0', '${order.created_at}', '${order.id}');" title="영수증 자동 확인/출력" style="padding:2px 6px; font-size:0.75rem; margin-top:4px; display:inline-flex; align-items:center; gap:3px; background:#e8f0fe; color:#1a73e8; border:1px solid #aecbfa; cursor:pointer;"><i class="fa-solid fa-receipt"></i> 영수증</button>`;
            }

            let taxBadgeHtml = '';
            if (metaForRow.receiptType === 'tax_invoice' || metaForRow.receiptType === 'cash_receipt') {
                const isIssued = metaForRow.receiptStatus === 'issued';
                const kindLabel = metaForRow.receiptType === 'tax_invoice' ? '세금계산서' : '현금영수증';
                const badgeStyle = isIssued
                    ? 'background:#dcfce7; color:#15803d; border:1px solid #bbf7d0;'
                    : 'background:#fef3c7; color:#b45309; border:1px solid #fde68a;';
                taxBadgeHtml = `<div style="margin-top:4px;"><span style="display:inline-block; font-size:0.72rem; font-weight:700; padding:2px 6px; border-radius:4px; ${badgeStyle}">${kindLabel} ${isIssued ? '완료' : '대기'}</span></div>`;
            }

            tr.className = 'clickable-order-row';
            tr.title = '클릭하여 주문자 및 발주 상세 정보 확인';
            tr.addEventListener('click', (e) => {
                if (e.target.closest('select, input, button, a, label')) return;
                openHomepageOrderDetail(order.id);
            });

            tr.innerHTML = `
                <td style="font-family:monospace; font-weight:bold; color:#555;" title="${fullId}">#${displayId}</td>
                <td style="font-weight:600;">${escapeOrderHtml(displayName)}${payMethodBadge} ${isPhoneOrder ? '<span style="font-size:0.75rem; background:#78909c; color:#fff; padding:2px 4px; border-radius:3px; font-weight:normal; margin-left:5px;">전화</span>' : ''}${recipientDiffBadge}</td>
                <td>${escapeOrderHtml(order.customer_phone || '-')}</td>
                <td style="max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeOrderHtml(order.product_name || '')}">${escapeOrderHtml(order.product_name || '정보없음')}</td>
                <td>${order.quantity || 1}개</td>
                <td style="font-weight:600;">${price.toLocaleString()}원</td>
                <td style="font-size:0.85rem; color:#666;">${dateStr}</td>
                <td>
                    <div style="display:flex; flex-direction:column; gap:4px; align-items:stretch; min-width:105px;">
                        ${courierSelectHtml}
                        ${trackingInputHtml}
                    </div>
                </td>
                <td>
                    ${statusBadge}
                    ${taxBadgeHtml}
                    ${receiptBtnHtml ? `<div style="margin-top:4px;">${receiptBtnHtml}</div>` : ''}
                </td>
                <td>${selectHtml}</td>
            `;

            tableBody.appendChild(tr);
        });
    }

    // 3. 주문 상태 업데이트
    async function updateHomepageOrderStatus(orderId, newStatus) {
        if (!confirm('주문의 배송 상태를 변경하시겠습니까?')) {
            applyHomepageOrderFilters();
            return false;
        }

        try {
            // 1. 기존 주문 정보(기존 상태 및 품목 정보) 조회
            const { data: order, error: fetchErr } = await db
                .from('orders')
                .select('*')
                .eq('id', orderId)
                .single();

            if (fetchErr) throw fetchErr;

            const oldStatus = order.status || 'pending';

            // PG 결제 자동 취소/환불 처리 (상태를 '취소'로 변경하는 경우)
            const payMethod = order.payment_method || (order.customer_name ? (order.customer_name.split('||')[1] || '') : '');
            const isBankPay = (payMethod === 'BANK');
            const isOnlinePay = (payMethod === 'CARD' || payMethod === 'BANK' || payMethod === 'CELLPHONE');

            let pgCancelledNotice = '';
            let orderTid = order.tid || null;
            if (!orderTid && order.customer_name && order.customer_name.includes('||TID:')) {
                const m = order.customer_name.match(/\|\|TID:([^|]+)/);
                if (m) orderTid = m[1];
            }

            if (newStatus === '취소' && orderTid && (order.total_price > 0)) {
                const pgConfirmMsg = isBankPay
                    ? '해당 주문은 실시간 계좌이체 결제 건(TID: ' + orderTid + ')입니다.\n나이스페이 PG사 계좌이체 자동 환불도 함께 실행하시겠습니까?'
                    : '해당 주문은 나이스페이 온라인 결제 건(TID: ' + orderTid + ')입니다.\n나이스페이 PG사 결제 승인도 함께 자동으로 취소하시겠습니까?';

                if (confirm(pgConfirmMsg)) {
                    try {
                        let cancelResult = null;
                        const cancelPayload = {
                            tid: orderTid,
                            orderId: order.id,
                            cancelAmt: order.total_price,
                            cancelMsg: '관리자 주문 상태 취소 승인',
                            payMethod: payMethod
                        };
                        try {
                            const cRes = await fetch('/api/nicepay-cancel', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(cancelPayload)
                            });
                            if (cRes.ok) cancelResult = await cRes.json();
                        } catch (e1) {}

                        if (!cancelResult) {
                            try {
                                const edgeRes = await fetch('https://xxvfgnoffomrhtxitqkj.supabase.co/functions/v1/nicepay-callback?action=cancel', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify(cancelPayload)
                                });
                                if (edgeRes.ok) cancelResult = await edgeRes.json();
                            } catch (e2) {}
                        }

                        if (cancelResult && (cancelResult.success || cancelResult.resultCode === '2001' || cancelResult.resultCode === '2211' || cancelResult.resultCode === '0000' || cancelResult.resultCode === '2012' || cancelResult.resultCode === '2212' || cancelResult.isAlreadyCancelled || (cancelResult.resultMsg && (cancelResult.resultMsg.includes('이미 취소') || cancelResult.resultMsg.includes('이미 환불'))))) {
                            pgCancelledNotice = isBankPay
                                ? '\n(나이스페이 실시간 계좌이체 자동 환불 요청이 정상 처리되었습니다.)'
                                : '\n(나이스페이 결제 승인이 PG사에서 정상 취소되었습니다.)';
                        } else {
                            alert('나이스페이 결제 취소/환불 요청 결과: ' + (cancelResult ? (cancelResult.resultMsg || cancelResult.resultCode) : '통신 실패') + '\n주문 상태 변경은 계속 진행되나, 나이스페이 관리자 페이지에서 취소/환불 여부를 확인해 주세요.');
                        }
                    } catch (pgErr) {
                        console.error('관리자 PG 취소 통신 오류:', pgErr);
                    }
                }
            } else if (newStatus === '취소' && !orderTid && isOnlinePay && (order.total_price > 0)) {
                const noTidMsg = isBankPay
                    ? '해당 주문은 실시간 계좌이체 건이지만 거래식별번호(TID)가 저장되어 있지 않아 자동 환불을 실행할 수 없습니다.\n(상세 모달에서 TID를 등록한 뒤 취소하거나 나이스페이 관리자에서 직접 환불해야 합니다.)\n\n주문 상태만 취소로 변경하시겠습니까?'
                    : '해당 주문은 온라인 결제 건이지만 거래식별번호(TID)가 저장되어 있지 않아 PG 자동 취소를 실행할 수 없습니다.\n\n주문 상태만 취소로 변경하시겠습니까?';
                if (!confirm(noTidMsg)) {
                    applyHomepageOrderFilters();
                    return false;
                }
            }

            // 2. 주문 상태 업데이트 진행
            const { error: updateErr } = await db
                .from('orders')
                .update({ status: newStatus })
                .eq('id', orderId);

            if (updateErr) throw updateErr;

            // 3. 재고 차감 여부를 inventory_logs 조회를 통해 확인
            const searchReason = `#${orderId}`;
            const { data: existingLogs, error: logCheckErr } = await db
                .from('inventory_logs')
                .select('id')
                .like('reason', `%${searchReason}%`);

            const isAlreadyDeducted = !logCheckErr && existingLogs && existingLogs.length > 0;
            const isCompletedStatus = (newStatus === '준비중' || newStatus === '배송중' || newStatus === '배송완료');

            // 4. 아직 차감되지 않았고, 완료 성격의 상태로 변경될 때 재고 차감 처리 (정규화 items 우선, 레거시 폴백)
            if (!isAlreadyDeducted && isCompletedStatus) {
                let items = Array.isArray(order.items) ? order.items : null;
                if (!items) {
                    const parts = order.customer_name ? order.customer_name.split('||') : [];
                    if (parts.length > 3) {
                        try {
                            items = JSON.parse(parts[3]);
                        } catch (jsonErr) {
                            console.error('주문 품목 메타데이터 파싱 중 오류:', jsonErr);
                        }
                    }
                }
                if (Array.isArray(items)) {
                    for (const item of items) {
                        const pid = item.id;
                        const qty = parseInt(item.qty) || 0;
                        const pName = item.name || order.product_name;

                        if (pid && qty > 0) {
                            const { error: logErr } = await db.from('inventory_logs').insert([{
                                product_id: pid,
                                change_amount: -qty,
                                reason: `[${pName}] 홈페이지 주문 입금확인 출고 (주문번호: #${orderId})`,
                                manager_name: (loggedInUser && loggedInUser.full_name) ? loggedInUser.full_name : '관리자(수동확인)'
                            }]);
                            if (logErr) {
                                console.error(`재고 로그 생성 실패 (제품 ID: ${pid}):`, logErr);
                            }
                        }
                    }
                }
            }

            // 취소 시 포인트 환불 및 재고 복구 처리
            if (newStatus === '취소') {
                // 재고 복구
                if (isAlreadyDeducted) {
                    try {
                        const { data: logsToRestore } = await db
                            .from('inventory_logs')
                            .select('*')
                            .like('reason', `%${searchReason}%`);
                        if (logsToRestore && logsToRestore.length > 0) {
                            const alreadyRestored = logsToRestore.some(l => l.change_amount > 0 && (l.reason || '').includes('주문취소'));
                            if (!alreadyRestored) {
                                for (const dLog of logsToRestore) {
                                    if (dLog.change_amount < 0) {
                                        await db.from('inventory_logs').insert([{
                                            product_id: dLog.product_id,
                                            change_amount: Math.abs(dLog.change_amount),
                                            reason: `[주문취소] 관리자 주문 취소로 인한 재고 복구 (주문번호: #${orderId})`,
                                            manager_name: (loggedInUser && loggedInUser.full_name) ? loggedInUser.full_name : '관리자'
                                        }]);
                                    }
                                }
                            }
                        }
                    } catch (invErr) {
                        console.error('관리자 주문 취소 재고 복구 오류:', invErr);
                    }
                }

                // 포인트 환불 (정규화 컬럼 우선, 레거시 폴백)
                const hasUsedPoints = (Number(order.used_points) > 0) || (order.customer_name && order.customer_name.includes('||USED_POINTS:'));
                if (hasUsedPoints) {
                    try {
                        const mPts = order.customer_name ? order.customer_name.match(/\|\|USED_POINTS:(\d+)/) : null;
                        const mUid = order.customer_name ? order.customer_name.match(/\|\|USER_ID:([^|]+)/) : null;
                        const usedPts = Number(order.used_points) > 0 ? Number(order.used_points) : (mPts ? parseInt(mPts[1], 10) : 0);
                        const uid = order.user_id || (mUid ? mUid[1] : '');
                        if (usedPts > 0 && uid) {
                            const currPts = (typeof window.getUserPoints === 'function') ? await window.getUserPoints(uid) : 0;
                            const refundedPts = currPts + usedPts;
                            if (typeof window.setUserPoints === 'function') {
                                await window.setUserPoints(uid, refundedPts);
                            }
                            const { data: logCfg } = await db.from('site_configs').select('value').eq('key', 'point_logs').single();
                            const logs = logCfg && Array.isArray(logCfg.value) ? logCfg.value : [];
                            logs.unshift({
                                id: 'LOG_' + Date.now(),
                                timestamp: new Date().toLocaleString('ko-KR'),
                                type: '환불 지급 (+)',
                                target: order.customer_name.split('||')[0],
                                details: `+${usedPts.toLocaleString()} P (최종 보유: ${refundedPts.toLocaleString()} P)`,
                                reason: `관리자 주문 취소 포인트 환불 (주문번호: #${orderId})`,
                                manager: (loggedInUser && loggedInUser.full_name) ? loggedInUser.full_name : '관리자'
                            });
                            await db.from('site_configs').upsert({ key: 'point_logs', value: logs });
                        }
                    } catch (pe) {
                        console.error('관리자 주문 취소 포인트 환불 오류:', pe);
                    }
                }
            }

            alert('배송 상태가 성공적으로 변경되었습니다.' + pgCancelledNotice);

            await fetchHomepageOrders(true);

            if (typeof fetchOrders === 'function') {
                await fetchOrders();
            }
            return true;
        } catch (err) {
            console.error('주문 상태 변경 오류:', err);
            alert('상태 변경에 실패했습니다: ' + err.message);
            applyHomepageOrderFilters();
            return false;
        }
    }

    // 3.4 택배사 업데이트
    async function updateHomepageOrderCourier(orderId, courierName) {
        try {
            const { error } = await db
                .from('orders')
                .update({ delivery_company: courierName })
                .eq('id', orderId);

            if (error) throw error;

            console.log(`Order ${orderId} courier updated to ${courierName}`);
            await fetchHomepageOrders(true);
        } catch (err) {
            console.error('택배사 업데이트 오류:', err);
            alert('택배사 저장에 실패했습니다: ' + err.message);
            applyHomepageOrderFilters();
        }
    }

    // 3.5 운송장 번호 업데이트
    async function updateHomepageOrderTracking(orderId, trackingNumber) {
        try {
            const { error } = await db
                .from('orders')
                .update({ tracking_number: trackingNumber })
                .eq('id', orderId);

            if (error) throw error;

            console.log(`Order ${orderId} tracking number updated to ${trackingNumber}`);
            await fetchHomepageOrders(true);
        } catch (err) {
            console.error('운송장 번호 업데이트 오류:', err);
            alert('운송장 번호 저장에 실패했습니다: ' + err.message);
            applyHomepageOrderFilters();
        }
    }

    // 4. 주문 상세 정보 모달 로직
    let currentDetailOrderId = null;
    let currentDetailResolvedAddress = '';
    let currentDetailMeta = null;
    let currentDetailOrder = null;

    function escapeOrderHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function safeDecodeOrderVal(val) {
        try {
            return decodeURIComponent(val);
        } catch (e) {
            return val;
        }
    }

    function extractOrderTag(rawName, key) {
        if (!rawName) return '';
        const re = new RegExp(`\\|\\|${key}:([^|]+)`);
        const m = rawName.match(re);
        return m ? safeDecodeOrderVal(m[1]) : '';
    }

    function upsertOrderTag(rawName, key, val) {
        const cleaned = (rawName || '').replace(new RegExp(`\\|\\|${key}:[^|]*`, 'g'), '');
        return val ? `${cleaned}||${key}:${encodeURIComponent(val)}` : cleaned;
    }

    function parseHomepageOrderMetadata(order) {
        const rawName = order.customer_name || '';
        const isPhoneOrder = rawName.startsWith('[전화] ') || order.payment_method === 'PHONE';
        const parts = rawName.split('||');

        if (isPhoneOrder) {
            const buyerName = (parts[0] || '').replace('[전화] ', '') || '익명';
            const recipientName = order.recipient_name || extractOrderTag(rawName, 'RECIP_NAME') || buyerName;
            const recipientPhone = order.recipient_phone || extractOrderTag(rawName, 'RECIP_PHONE') || order.customer_phone || '';
            const isDifferentRecipient = Boolean(
                (recipientName && recipientName !== buyerName) ||
                (recipientPhone && order.customer_phone && recipientPhone !== order.customer_phone)
            );
            const items = Array.isArray(order.items) && order.items.length > 0
                ? order.items
                : [{
                    id: null,
                    name: order.product_name || '정보없음',
                    qty: Number(order.quantity) || 1,
                    price: null
                }];

            return {
                isPhoneOrder: true,
                buyerName,
                recipientName,
                recipientPhone,
                isDifferentRecipient,
                payMethodCode: 'PHONE',
                payMethodLabel: '전화 발주',
                org: order.organization || '',
                items,
                address: (order.address || extractOrderTag(rawName, 'ADDR')).replace(/\|\|/g, ' ').trim(),
                email: order.customer_email || extractOrderTag(rawName, 'EMAIL'),
                rawTotalPrice: order.raw_total_price !== undefined && order.raw_total_price !== null ? Number(order.raw_total_price) : null,
                couponDiscount: Number(order.coupon_discount) || 0,
                couponName: order.coupon_name || '',
                usedPoints: Number(order.used_points) || 0,
                userId: order.user_id || '',
                tid: order.tid || '',
                customerMemo: order.customer_memo || ((parts[2] && parts[2] !== '-') ? parts[2] : ''),
                phoneManager: parts[1] || '',
                phoneFileUrl: parts[3] || '',
                adminMemo: order.admin_memo || extractOrderTag(rawName, 'ADMIN_MEMO'),
                receiptType: order.receipt_type || extractOrderTag(rawName, 'RCPT_TYPE') || 'none',
                receiptBizNumber: order.receipt_biz_number || extractOrderTag(rawName, 'RCPT_NUM') || '',
                receiptCompanyName: order.receipt_company_name || extractOrderTag(rawName, 'RCPT_COMP') || '',
                receiptCeoName: order.receipt_ceo_name || extractOrderTag(rawName, 'RCPT_CEO') || '',
                receiptEmail: order.receipt_email || extractOrderTag(rawName, 'RCPT_EMAIL') || '',
                receiptStatus: order.receipt_status || extractOrderTag(rawName, 'RCPT_STATUS') || 'none'
            };
        }

        const buyerName = parts[0] || '익명';
        const payMethodCode = order.payment_method || parts[1] || '';
        let payMethodLabel = '미지정';
        if (payMethodCode === 'CARD') payMethodLabel = '신용카드 (NICEPAY)';
        else if (payMethodCode === 'BANK') payMethodLabel = '실시간 계좌이체 (NICEPAY)';
        else if (payMethodCode === 'DIRECT_BANK') payMethodLabel = '무통장입금';
        else if (payMethodCode === 'POINT') payMethodLabel = '포인트/쿠폰 전액결제';

        const org = order.organization || parts[2] || '';
        let items = Array.isArray(order.items) ? order.items : [];
        if (items.length === 0 && parts[3]) {
            try {
                const parsed = JSON.parse(parts[3]);
                if (Array.isArray(parsed)) items = parsed;
            } catch (e) {}
        }
        if (items.length === 0) {
            items = [{
                id: null,
                name: order.product_name || '정보없음',
                qty: Number(order.quantity) || 1,
                price: null
            }];
        }

        const rawAddr = order.address || extractOrderTag(rawName, 'ADDR');
        const address = rawAddr ? rawAddr.replace(/\|\|/g, ' ').trim() : '';
        const email = order.customer_email || extractOrderTag(rawName, 'EMAIL');
        const rawTotalStr = extractOrderTag(rawName, 'RAW_TOTAL');
        const rawTotalPrice = (order.raw_total_price !== undefined && order.raw_total_price !== null)
            ? Number(order.raw_total_price)
            : (rawTotalStr ? Number(rawTotalStr) : null);
        const couponDiscStr = extractOrderTag(rawName, 'COUPON_DISC');
        const couponDiscount = (order.coupon_discount !== undefined && order.coupon_discount !== null && Number(order.coupon_discount) > 0)
            ? Number(order.coupon_discount)
            : (couponDiscStr ? (Number(couponDiscStr) || 0) : 0);
        const couponName = order.coupon_name || extractOrderTag(rawName, 'COUPON_NAME');
        const customerMemo = order.customer_memo || extractOrderTag(rawName, 'MEMO');
        const adminMemo = order.admin_memo || extractOrderTag(rawName, 'ADMIN_MEMO');
        const usedPtsMatch = rawName.match(/\|\|USED_POINTS:(\d+)/);
        const usedPoints = (order.used_points !== undefined && order.used_points !== null && Number(order.used_points) > 0)
            ? Number(order.used_points)
            : (usedPtsMatch ? (parseInt(usedPtsMatch[1], 10) || 0) : 0);
        const uidMatch = rawName.match(/\|\|USER_ID:([^|]+)/);
        const userId = order.user_id || (uidMatch ? uidMatch[1] : '');
        const tidMatch = rawName.match(/\|\|TID:([^|]+)/);
        const tid = order.tid || (tidMatch ? tidMatch[1] : '');

        const recipientName = order.recipient_name || extractOrderTag(rawName, 'RECIP_NAME') || buyerName;
        const recipientPhone = order.recipient_phone || extractOrderTag(rawName, 'RECIP_PHONE') || order.customer_phone || '';
        const isDifferentRecipient = Boolean(
            (recipientName && recipientName !== buyerName) ||
            (recipientPhone && order.customer_phone && recipientPhone !== order.customer_phone)
        );

        const receiptType = order.receipt_type || extractOrderTag(rawName, 'RCPT_TYPE') || 'none';
        const receiptBizNumber = order.receipt_biz_number || extractOrderTag(rawName, 'RCPT_NUM') || '';
        const receiptCompanyName = order.receipt_company_name || extractOrderTag(rawName, 'RCPT_COMP') || '';
        const receiptCeoName = order.receipt_ceo_name || extractOrderTag(rawName, 'RCPT_CEO') || '';
        const receiptEmail = order.receipt_email || extractOrderTag(rawName, 'RCPT_EMAIL') || '';
        const receiptStatus = order.receipt_status || extractOrderTag(rawName, 'RCPT_STATUS') || (receiptType !== 'none' ? 'pending' : 'none');

        return {
            isPhoneOrder: false,
            buyerName,
            recipientName,
            recipientPhone,
            isDifferentRecipient,
            payMethodCode,
            payMethodLabel,
            org,
            items,
            address,
            email,
            rawTotalPrice,
            couponDiscount,
            couponName,
            usedPoints,
            userId,
            tid,
            customerMemo,
            adminMemo,
            receiptType,
            receiptBizNumber,
            receiptCompanyName,
            receiptCeoName,
            receiptEmail,
            receiptStatus
        };
    }

    function getOrderStatusStyle(status) {
        if (status === 'pending') return { text: '결제대기', bg: '#ffebee', color: '#c62828' };
        if (status === '준비중') return { text: '배송준비중', bg: '#e8f5e9', color: '#2e7d32' };
        if (status === '배송중') return { text: '배송중', bg: '#e3f2fd', color: '#1565c0' };
        if (status === '배송완료') return { text: '배송완료', bg: '#f1f8e9', color: '#558b2f' };
        if (status === '취소') return { text: '주문취소', bg: '#efebe9', color: '#4e342e' };
        return { text: status || '미지정', bg: '#eceff1', color: '#37474f' };
    }

    async function copyTextWithFeedback(text, btnEl, defaultHtml) {
        if (!text) {
            alert('복사할 내용이 없습니다.');
            return;
        }
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            if (btnEl) {
                btnEl.innerHTML = '<i class="fa-solid fa-check"></i> 복사됨';
                setTimeout(() => { btnEl.innerHTML = defaultHtml; }, 1600);
            }
        } catch (err) {
            alert('복사에 실패했습니다: ' + err.message);
        }
    }

    function renderOrderTaxReceiptSection(meta) {
        const typeLabelEl = document.getElementById('hodTaxTypeLabel');
        const statusBadgeEl = document.getElementById('hodTaxStatusBadge');
        const detailBoxEl = document.getElementById('hodTaxDetailBox');
        const numLabelEl = document.getElementById('hodTaxNumLabel');
        const bizNumEl = document.getElementById('hodTaxBizNumber');
        const compRowEl = document.getElementById('hodTaxCompanyRow');
        const compEl = document.getElementById('hodTaxCompany');
        const ceoRowEl = document.getElementById('hodTaxCeoRow');
        const ceoEl = document.getElementById('hodTaxCeo');
        const emailRowEl = document.getElementById('hodTaxEmailRow');
        const emailEl = document.getElementById('hodTaxEmail');
        const toggleBtn = document.getElementById('hodToggleTaxStatusBtn');

        if (!typeLabelEl || !detailBoxEl) return;

        if (meta.receiptType === 'tax_invoice' || meta.receiptType === 'cash_receipt') {
            const isTax = meta.receiptType === 'tax_invoice';
            const isIssued = meta.receiptStatus === 'issued';

            typeLabelEl.textContent = isTax ? '세금계산서 신청' : '현금영수증 신청';
            statusBadgeEl.style.display = 'inline-flex';
            statusBadgeEl.textContent = isIssued ? '발행 완료' : '발행 대기';
            statusBadgeEl.style.background = isIssued ? '#dcfce7' : '#fef3c7';
            statusBadgeEl.style.color = isIssued ? '#15803d' : '#b45309';

            detailBoxEl.style.display = 'flex';
            numLabelEl.textContent = isTax ? '사업자등록번호' : '발급 번호';
            bizNumEl.textContent = meta.receiptBizNumber || '-';

            if (isTax) {
                compRowEl.style.display = 'flex';
                compEl.textContent = meta.receiptCompanyName || '-';
                if (meta.receiptCeoName) {
                    ceoRowEl.style.display = 'flex';
                    ceoEl.textContent = meta.receiptCeoName;
                } else {
                    ceoRowEl.style.display = 'none';
                }
                emailRowEl.style.display = 'flex';
                emailEl.textContent = meta.receiptEmail || '-';
            } else {
                compRowEl.style.display = 'none';
                ceoRowEl.style.display = 'none';
                emailRowEl.style.display = 'none';
            }

            if (toggleBtn) {
                if (isIssued) {
                    toggleBtn.innerHTML = '<i class="fa-solid fa-rotate-left"></i> 발행 대기로 되돌리기';
                    toggleBtn.style.background = '#fff7ed';
                    toggleBtn.style.color = '#c2410c';
                    toggleBtn.style.borderColor = '#fed7aa';
                } else {
                    toggleBtn.innerHTML = '<i class="fa-solid fa-check"></i> 발행 완료 처리';
                    toggleBtn.style.background = '#ecfdf5';
                    toggleBtn.style.color = '#047857';
                    toggleBtn.style.borderColor = '#a7f3d0';
                }
            }
        } else {
            typeLabelEl.textContent = meta.payMethodCode === 'CARD' ? '카드 매출전표 (자동)' : '미신청';
            statusBadgeEl.style.display = 'none';
            detailBoxEl.style.display = 'none';
        }
    }

    function updateDetailTrackingLookupLink(courier, tracking) {
        const lookupLink = document.getElementById('hodTrackingLookupLink');
        if (!lookupLink) return;
        const t = (tracking || '').trim();
        if (t) {
            const q = courier ? `${courier} ${t}` : t;
            lookupLink.href = `https://search.naver.com/search.naver?query=${encodeURIComponent(q)}`;
            lookupLink.style.display = 'inline-flex';
        } else {
            lookupLink.style.display = 'none';
        }
    }

    function renderOrderDetailItemsTable(order, meta) {
        const tbody = document.getElementById('hodItemsTableBody');
        const summaryBadge = document.getElementById('hodItemsSummaryBadge');
        if (!tbody) return;

        const items = meta.items || [];
        const totalQty = items.reduce((acc, it) => acc + (Number(it.qty) || 0), 0) || Number(order.quantity) || 1;
        if (summaryBadge) {
            summaryBadge.textContent = `${items.length}종 / 총 ${totalQty.toLocaleString()}개`;
        }

        if (items.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#94a3b8; padding:18px;">품목 정보가 없습니다.</td></tr>';
            return;
        }

        tbody.innerHTML = items.map(item => {
            const qty = Number(item.qty) || 1;
            const prod = (globalProducts || []).find(p =>
                (item.id && String(p.id) === String(item.id)) ||
                (!item.id && p.name && cleanHTMLAttr(p.name) === cleanHTMLAttr(item.name))
            );

            let unitPrice = (item.price !== undefined && item.price !== null) ? Number(item.price) : null;
            let lineTotal = unitPrice !== null ? unitPrice * qty : null;

            if (lineTotal === null && items.length === 1) {
                const fallbackTotal = meta.rawTotalPrice !== null ? meta.rawTotalPrice : Number(order.total_price);
                if (!isNaN(fallbackTotal)) {
                    lineTotal = fallbackTotal;
                    unitPrice = Math.round(fallbackTotal / qty);
                }
            }

            let stockHtml = '<span style="color:#94a3b8; font-size:0.8rem;">-</span>';
            if (prod && prod.stock !== undefined && prod.stock !== null) {
                const st = Number(prod.stock);
                if (st <= 0) {
                    stockHtml = `<span style="background:#fee2e2; color:#dc2626; padding:2px 7px; border-radius:10px; font-size:0.78rem; font-weight:700;">품절 (0)</span>`;
                } else if (st < qty) {
                    stockHtml = `<span style="background:#fef3c7; color:#b45309; padding:2px 7px; border-radius:10px; font-size:0.78rem; font-weight:700;">${st}개 (부족)</span>`;
                } else {
                    stockHtml = `<span style="color:#15803d; font-weight:600; font-size:0.84rem;">${st.toLocaleString()}개</span>`;
                }
            }

            const thumbHtml = prod && prod.image_url
                ? `<img src="${escapeOrderHtml(prod.image_url)}" alt="" style="width:36px; height:36px; object-fit:contain; border-radius:6px; border:1px solid #e2e8f0; background:#fff; flex-shrink:0;">`
                : `<div style="width:36px; height:36px; border-radius:6px; background:#f1f5f9; color:#94a3b8; display:flex; align-items:center; justify-content:center; flex-shrink:0;"><i class="fa-solid fa-box"></i></div>`;

            return `
                <tr>
                    <td>
                        <div style="display:flex; align-items:center; gap:10px;">
                            ${thumbHtml}
                            <div>
                                <div style="font-weight:600; color:#0f172a; line-height:1.35;">${escapeOrderHtml(item.name || order.product_name || '-')}</div>
                                ${item.id ? `<div style="font-size:0.75rem; color:#94a3b8;">상품ID: ${escapeOrderHtml(item.id)}</div>` : ''}
                            </div>
                        </div>
                    </td>
                    <td style="text-align:right; color:#475569;">${unitPrice !== null ? unitPrice.toLocaleString() + '원' : '-'}</td>
                    <td style="text-align:center; font-weight:700; color:#0f172a;">${qty.toLocaleString()}개</td>
                    <td style="text-align:right; font-weight:700; color:#0f172a;">${lineTotal !== null ? lineTotal.toLocaleString() + '원' : '-'}</td>
                    <td style="text-align:center;" class="hod-no-print">${stockHtml}</td>
                </tr>
            `;
        }).join('');
    }

    async function openHomepageOrderDetail(orderId) {
        const modal = document.getElementById('homepageOrderDetailModal');
        if (!modal) return;

        let order = globalHomepageOrders.find(o => String(o.id) === String(orderId));
        if (!order && window.adminOrdersMap) {
            order = window.adminOrdersMap[orderId];
        }
        if (!order) {
            const { data } = await db.from('orders').select('*').eq('id', orderId).single();
            order = data;
        }
        if (!order) {
            alert('주문 정보를 찾을 수 없습니다.');
            return;
        }

        // 제품 목록이 아직 로드되지 않은 경우 재고/이미지 표시를 위해 로드
        if (!globalProducts || globalProducts.length === 0) {
            try {
                const { data: prods } = await db.from('products').select('id, name, price, stock, image_url');
                if (prods) globalProducts = prods;
            } catch (e) {}
        }

        const meta = parseHomepageOrderMetadata(order);
        currentDetailOrderId = order.id;
        currentDetailOrder = order;
        currentDetailMeta = meta;
        currentDetailResolvedAddress = meta.address || '';

        const displayId = order.id ? order.id.toString().substring(0, 8).toUpperCase() : 'N/A';
        const statusInfo = getOrderStatusStyle(order.status || 'pending');
        const createdAtStr = order.created_at ? new Date(order.created_at).toLocaleString('ko-KR') : '-';

        document.getElementById('hodOrderNumber').textContent = `#${displayId}`;
        document.getElementById('hodCreatedAt').textContent = createdAtStr;

        const typeBadge = document.getElementById('hodOrderTypeBadge');
        if (meta.isPhoneOrder) {
            typeBadge.textContent = '전화 발주';
            typeBadge.style.background = '#f1f5f9';
            typeBadge.style.color = '#475569';
        } else {
            typeBadge.textContent = '홈페이지 주문';
            typeBadge.style.background = '#e0f2fe';
            typeBadge.style.color = '#0369a1';
        }

        const statusBadge = document.getElementById('hodStatusBadge');
        statusBadge.textContent = statusInfo.text;
        statusBadge.style.background = statusInfo.bg;
        statusBadge.style.color = statusInfo.color;

        // 주문자 / 배송지 정보
        document.getElementById('hodCustomerName').textContent = meta.buyerName;

        const orgRow = document.getElementById('hodOrgRow');
        const orgEl = document.getElementById('hodOrg');
        if (meta.org) {
            orgRow.style.display = 'flex';
            orgEl.textContent = meta.org;
        } else {
            orgRow.style.display = 'none';
            orgEl.textContent = '-';
        }

        const phoneVal = order.customer_phone || '-';
        const phoneLink = document.getElementById('hodCustomerPhoneLink');
        phoneLink.textContent = phoneVal;
        phoneLink.href = order.customer_phone ? `tel:${order.customer_phone.replace(/[^0-9+]/g, '')}` : '#';

        const emailRow = document.getElementById('hodEmailRow');
        const emailEl = document.getElementById('hodEmail');
        if (meta.email) {
            emailRow.style.display = 'flex';
            emailEl.textContent = meta.email;
        } else {
            emailRow.style.display = 'none';
            emailEl.textContent = '-';
        }

        const memberRow = document.getElementById('hodMemberRow');
        memberRow.style.display = 'none';
        document.getElementById('hodMemberInfo').textContent = '-';

        // 수령인(받는 분) 표시 (주문자 동일 vs 대리 발주)
        const recipSummaryEl = document.getElementById('hodRecipientSummary');
        const recipDiffBox = document.getElementById('hodRecipientDiffBox');
        if (meta.isDifferentRecipient) {
            if (recipSummaryEl) {
                recipSummaryEl.innerHTML = '<span style="background:#e0f2fe; color:#0369a1; padding:2px 8px; border-radius:4px; font-size:0.8rem; font-weight:700;">별도 수령인 (대리 발주)</span>';
            }
            if (recipDiffBox) {
                recipDiffBox.style.display = 'block';
                document.getElementById('hodRecipientName').textContent = meta.recipientName || '-';
                const recipPh = meta.recipientPhone || '-';
                const recipLink = document.getElementById('hodRecipientPhoneLink');
                recipLink.textContent = recipPh;
                recipLink.href = meta.recipientPhone ? `tel:${meta.recipientPhone.replace(/[^0-9+]/g, '')}` : '#';
            }
        } else {
            if (recipSummaryEl) {
                recipSummaryEl.innerHTML = '<span style="background:#f1f5f9; color:#475569; padding:2px 8px; border-radius:4px; font-size:0.8rem; font-weight:600;">주문자 동일</span>';
            }
            if (recipDiffBox) recipDiffBox.style.display = 'none';
        }

        const addressEl = document.getElementById('hodAddress');
        addressEl.innerHTML = meta.address
            ? escapeOrderHtml(meta.address)
            : '<span style="color:#94a3b8;">주문 시점 주소 확인 중...</span>';

        const customerMemoRow = document.getElementById('hodCustomerMemoRow');
        const customerMemoEl = document.getElementById('hodCustomerMemo');
        if (meta.customerMemo) {
            customerMemoRow.style.display = 'flex';
            customerMemoEl.textContent = meta.customerMemo;
        } else {
            customerMemoRow.style.display = 'none';
            customerMemoEl.textContent = '-';
        }

        // 결제 정보
        document.getElementById('hodPayMethod').textContent = meta.payMethodLabel;

        const isOnlinePay = meta.payMethodCode === 'CARD' || meta.payMethodCode === 'BANK';
        const tidRow = document.getElementById('hodTidRow');
        const tidEl = document.getElementById('hodTid');
        if (meta.tid) {
            tidRow.style.display = 'flex';
            tidEl.textContent = meta.tid;
            tidEl.style.color = '#475569';
        } else if (isOnlinePay) {
            tidRow.style.display = 'flex';
            tidEl.textContent = '미등록 (자동환불 시 우측 연필 아이콘으로 입력 필요)';
            tidEl.style.color = '#dc2626';
        } else {
            tidRow.style.display = 'none';
        }

        const isPaid = order.status !== 'pending' && order.status !== '결제대기' && order.status !== 'cancel' && order.status !== '취소';
        const receiptBtn = document.getElementById('hodReceiptBtn');
        if (receiptBtn) {
            if (meta.tid || isPaid || isOnlinePay) {
                receiptBtn.style.display = 'inline-flex';
                receiptBtn.onclick = () => {
                    if (window.openOrderReceiptModal) window.openOrderReceiptModal(order);
                    else openNicepayReceipt(meta.tid || '', '0', order.created_at, order.id);
                };
            } else {
                receiptBtn.style.display = 'none';
            }
        }

        const totalPrice = Number(order.total_price) || 0;
        const rawTotalRow = document.getElementById('hodRawTotalRow');
        if (meta.rawTotalPrice !== null && (meta.usedPoints > 0 || meta.couponDiscount > 0)) {
            rawTotalRow.style.display = 'flex';
            document.getElementById('hodRawTotal').textContent = `${meta.rawTotalPrice.toLocaleString()}원`;
        } else {
            rawTotalRow.style.display = 'none';
        }

        const usedPtsRow = document.getElementById('hodUsedPointsRow');
        if (meta.usedPoints > 0) {
            usedPtsRow.style.display = 'flex';
            document.getElementById('hodUsedPoints').textContent = `-${meta.usedPoints.toLocaleString()} P`;
        } else {
            usedPtsRow.style.display = 'none';
        }

        const couponRow = document.getElementById('hodCouponRow');
        if (meta.couponDiscount > 0) {
            couponRow.style.display = 'flex';
            document.getElementById('hodCouponInfo').textContent = meta.couponName
                ? `-${meta.couponDiscount.toLocaleString()}원 (${meta.couponName})`
                : `-${meta.couponDiscount.toLocaleString()}원`;
        } else {
            couponRow.style.display = 'none';
        }

        document.getElementById('hodTotalPrice').textContent = `${totalPrice.toLocaleString()}원`;

        // 지출증빙 (세금계산서 / 현금영수증) 렌더링
        renderOrderTaxReceiptSection(meta);

        // 배송 정보 수정 영역 세팅
        document.getElementById('hodCourierSelect').value = order.delivery_company || '';
        document.getElementById('hodTrackingInput').value = order.tracking_number || '';
        const statusSel = document.getElementById('hodStatusSelect');
        if (statusSel) {
            const stVal = order.status || 'pending';
            const hasOption = Array.from(statusSel.options).some(opt => opt.value === stVal);
            statusSel.value = hasOption ? stVal : 'pending';
        }
        updateDetailTrackingLookupLink(order.delivery_company || '', order.tracking_number || '');

        // 발주 품목 테이블 렌더링
        renderOrderDetailItemsTable(order, meta);

        // 관리자 메모 세팅
        document.getElementById('hodAdminMemoInput').value = meta.adminMemo || '';
        document.getElementById('hodAdminMemoPrintText').textContent = meta.adminMemo || '작성된 메모 없음';
        document.getElementById('hodAdminMemoSavedMsg').style.display = 'none';

        modal.style.display = 'flex';

        // 회원 프로필(주소/사업자번호/이메일/기관명) 비동기 보강 조회
        if (meta.userId || order.customer_phone) {
            try {
                let profile = null;
                if (meta.userId) {
                    const { data } = await db.from('profiles').select('*').eq('id', meta.userId).maybeSingle();
                    profile = data;
                } else if (order.customer_phone) {
                    const { data } = await db.from('profiles').select('*').eq('phone', order.customer_phone).limit(1);
                    if (data && data.length > 0) profile = data[0];
                }

                if (currentDetailOrderId !== order.id) return;

                if (profile) {
                    const memberParts = [profile.user_type === 'business' ? '기업/기관 회원' : '개인 회원'];
                    if (profile.biz_number) memberParts.push(`사업자: ${profile.biz_number}`);
                    memberRow.style.display = 'flex';
                    document.getElementById('hodMemberInfo').textContent = memberParts.join(' · ');

                    if (!meta.org && profile.organization) {
                        orgRow.style.display = 'flex';
                        orgEl.innerHTML = `${escapeOrderHtml(profile.organization)} <span style="font-size:0.75rem; color:#64748b;">(회원정보)</span>`;
                    }
                    if (!meta.email && profile.email) {
                        emailRow.style.display = 'flex';
                        emailEl.textContent = profile.email;
                    }
                    if (!meta.address) {
                        const profAddr = (profile.address || '').replace(/\|\|/g, ' ').trim();
                        if (profAddr) {
                            currentDetailResolvedAddress = profAddr;
                            addressEl.innerHTML = `${escapeOrderHtml(profAddr)} <span style="display:inline-block; margin-left:6px; font-size:0.75rem; color:#0369a1; background:#e0f2fe; padding:1px 6px; border-radius:4px;">회원 프로필 주소</span>`;
                        } else {
                            addressEl.innerHTML = '<span style="color:#94a3b8;">주문 시점 주소 정보 없음</span>';
                        }
                    }
                } else if (!meta.address) {
                    addressEl.innerHTML = '<span style="color:#94a3b8;">주문 시점 주소 정보 없음 (비회원 이전 주문 또는 전화 발주)</span>';
                }
            } catch (profErr) {
                if (currentDetailOrderId === order.id && !meta.address) {
                    addressEl.innerHTML = '<span style="color:#94a3b8;">주소 정보를 불러올 수 없습니다.</span>';
                }
            }
        } else if (!meta.address) {
            addressEl.innerHTML = '<span style="color:#94a3b8;">주문 시점 주소 정보 없음</span>';
        }
    }

    // 주문 상세 모달 이벤트 바인딩
    const detailModal = document.getElementById('homepageOrderDetailModal');
    if (detailModal) {
        const closeDetailModal = () => {
            detailModal.style.display = 'none';
            currentDetailOrderId = null;
        };

        const closeBtn = document.getElementById('closeHomepageOrderDetailBtn');
        const cancelBtn = document.getElementById('cancelHomepageOrderDetailBtn');
        if (closeBtn) closeBtn.addEventListener('click', closeDetailModal);
        if (cancelBtn) cancelBtn.addEventListener('click', closeDetailModal);
        detailModal.addEventListener('click', (e) => {
            if (e.target === detailModal) closeDetailModal();
        });

        const copyAddrBtn = document.getElementById('hodCopyAddressBtn');
        if (copyAddrBtn) {
            copyAddrBtn.addEventListener('click', () => {
                copyTextWithFeedback(currentDetailResolvedAddress, copyAddrBtn, '<i class="fa-regular fa-copy"></i> 주소 복사');
            });
        }

        const copyPhoneBtn = document.getElementById('hodCopyPhoneBtn');
        if (copyPhoneBtn) {
            copyPhoneBtn.addEventListener('click', () => {
                const ph = currentDetailOrder ? (currentDetailOrder.customer_phone || '') : '';
                copyTextWithFeedback(ph, copyPhoneBtn, '<i class="fa-regular fa-copy"></i>');
            });
        }

        const copyRecipPhoneBtn = document.getElementById('hodCopyRecipientPhoneBtn');
        if (copyRecipPhoneBtn) {
            copyRecipPhoneBtn.addEventListener('click', () => {
                const ph = currentDetailMeta ? (currentDetailMeta.recipientPhone || '') : '';
                copyTextWithFeedback(ph, copyRecipPhoneBtn, '<i class="fa-regular fa-copy"></i>');
            });
        }

        const editTidBtn = document.getElementById('hodEditTidBtn');
        if (editTidBtn) {
            editTidBtn.addEventListener('click', async () => {
                if (!currentDetailOrder || !currentDetailMeta) return;
                const inputTid = prompt('나이스페이 관리자 페이지에서 확인한 거래번호(TID)를 입력하세요.', currentDetailMeta.tid || '');
                if (inputTid === null) return;
                const trimmedTid = inputTid.trim();
                try {
                    const updatedCustomerName = upsertOrderTag(currentDetailOrder.customer_name, 'TID', trimmedTid);
                    let { error } = await db
                        .from('orders')
                        .update({
                            tid: trimmedTid || null,
                            customer_name: updatedCustomerName
                        })
                        .eq('id', currentDetailOrder.id);

                    if (error) {
                        const code = String(error.code || '');
                        const msg = String(error.message || '').toLowerCase();
                        if (code === 'PGRST204' || code === '42703' || msg.includes('schema cache') || msg.includes('does not exist')) {
                            const retry = await db
                                .from('orders')
                                .update({ customer_name: updatedCustomerName })
                                .eq('id', currentDetailOrder.id);
                            error = retry.error;
                        }
                    }

                    if (error) throw error;

                    currentDetailOrder.tid = trimmedTid || null;
                    currentDetailOrder.customer_name = updatedCustomerName;
                    currentDetailMeta.tid = trimmedTid;
                    const tidEl = document.getElementById('hodTid');
                    if (trimmedTid) {
                        tidEl.textContent = trimmedTid;
                        tidEl.style.color = '#475569';
                    } else {
                        tidEl.textContent = '미등록 (자동환불 시 우측 연필 아이콘으로 입력 필요)';
                        tidEl.style.color = '#dc2626';
                    }
                    alert('거래번호(TID)가 저장되었습니다.');
                    await fetchHomepageOrders(true);
                } catch (err) {
                    alert('TID 저장에 실패했습니다: ' + err.message);
                }
            });
        }

        const copyTaxNumBtn = document.getElementById('hodCopyTaxNumBtn');
        if (copyTaxNumBtn) {
            copyTaxNumBtn.addEventListener('click', () => {
                const num = currentDetailMeta ? (currentDetailMeta.receiptBizNumber || '') : '';
                copyTextWithFeedback(num, copyTaxNumBtn, '<i class="fa-regular fa-copy"></i>');
            });
        }

        const copyTaxEmailBtn = document.getElementById('hodCopyTaxEmailBtn');
        if (copyTaxEmailBtn) {
            copyTaxEmailBtn.addEventListener('click', () => {
                const em = currentDetailMeta ? (currentDetailMeta.receiptEmail || '') : '';
                copyTextWithFeedback(em, copyTaxEmailBtn, '<i class="fa-regular fa-copy"></i>');
            });
        }

        const toggleTaxStatusBtn = document.getElementById('hodToggleTaxStatusBtn');
        if (toggleTaxStatusBtn) {
            toggleTaxStatusBtn.addEventListener('click', async () => {
                if (!currentDetailOrder || !currentDetailMeta) return;
                const nextStatus = currentDetailMeta.receiptStatus === 'issued' ? 'pending' : 'issued';
                toggleTaxStatusBtn.disabled = true;

                try {
                    const updatedCustomerName = upsertOrderTag(currentDetailOrder.customer_name, 'RCPT_STATUS', nextStatus);
                    let { error } = await db
                        .from('orders')
                        .update({
                            receipt_status: nextStatus,
                            customer_name: updatedCustomerName
                        })
                        .eq('id', currentDetailOrder.id);

                    if (error) {
                        const code = String(error.code || '');
                        const msg = String(error.message || '').toLowerCase();
                        if (code === 'PGRST204' || code === '42703' || msg.includes('schema cache') || msg.includes('does not exist')) {
                            const retry = await db
                                .from('orders')
                                .update({ customer_name: updatedCustomerName })
                                .eq('id', currentDetailOrder.id);
                            error = retry.error;
                        }
                    }

                    if (error) throw error;

                    currentDetailOrder.receipt_status = nextStatus;
                    currentDetailOrder.customer_name = updatedCustomerName;
                    currentDetailMeta.receiptStatus = nextStatus;
                    renderOrderTaxReceiptSection(currentDetailMeta);
                    await fetchHomepageOrders(true);
                } catch (err) {
                    alert('증빙 발행 상태 변경에 실패했습니다: ' + err.message);
                } finally {
                    toggleTaxStatusBtn.disabled = false;
                }
            });
        }

        const copyShippingBtn = document.getElementById('hodCopyShippingBtn');
        if (copyShippingBtn) {
            copyShippingBtn.addEventListener('click', () => {
                if (!currentDetailOrder || !currentDetailMeta) return;
                const displayId = currentDetailOrder.id ? currentDetailOrder.id.toString().substring(0, 8).toUpperCase() : '';
                const itemsText = (currentDetailMeta.items || [])
                    .map(it => `${it.name || currentDetailOrder.product_name} x ${it.qty || 1}개`)
                    .join(', ');
                const recipLabel = currentDetailMeta.recipientName || currentDetailMeta.buyerName;
                const recipPhoneLabel = currentDetailMeta.recipientPhone || currentDetailOrder.customer_phone || '-';
                const lines = [
                    `[주문번호 #${displayId}]`,
                    `수령인: ${recipLabel}${currentDetailMeta.org ? ` (${currentDetailMeta.org})` : ''}`,
                    `연락처: ${recipPhoneLabel}`,
                    `배송지: ${currentDetailResolvedAddress || '미등록'}`,
                    `발주품목: ${itemsText}`
                ];
                if (currentDetailMeta.isDifferentRecipient) {
                    lines.push(`주문자(발주처): ${currentDetailMeta.buyerName} (${currentDetailOrder.customer_phone || '-'})`);
                }
                if (currentDetailMeta.customerMemo) {
                    lines.push(`요청사항: ${currentDetailMeta.customerMemo}`);
                }
                copyTextWithFeedback(lines.join('\n'), copyShippingBtn, '<i class="fa-solid fa-clipboard-list" style="color:#3498db;"></i> 택배 발송정보 전체 복사');
            });
        }

        const printBtn = document.getElementById('hodPrintBtn');
        if (printBtn) {
            printBtn.addEventListener('click', () => {
                document.body.classList.add('printing-order-detail');
                const cleanup = () => document.body.classList.remove('printing-order-detail');
                window.addEventListener('afterprint', cleanup, { once: true });
                window.print();
                setTimeout(cleanup, 1000);
            });
        }

        const saveDeliveryBtn = document.getElementById('hodSaveDeliveryBtn');
        if (saveDeliveryBtn) {
            saveDeliveryBtn.addEventListener('click', async () => {
                if (!currentDetailOrder) return;
                const orderId = currentDetailOrder.id;
                const newCourier = document.getElementById('hodCourierSelect').value;
                const newTracking = document.getElementById('hodTrackingInput').value.trim();
                const newStatus = document.getElementById('hodStatusSelect').value;
                const oldStatus = currentDetailOrder.status || 'pending';

                saveDeliveryBtn.disabled = true;
                saveDeliveryBtn.textContent = '저장중...';

                try {
                    const deliveryChanged =
                        (newCourier !== (currentDetailOrder.delivery_company || '')) ||
                        (newTracking !== (currentDetailOrder.tracking_number || ''));

                    if (deliveryChanged) {
                        const { error: delErr } = await db
                            .from('orders')
                            .update({
                                delivery_company: newCourier,
                                tracking_number: newTracking
                            })
                            .eq('id', orderId);
                        if (delErr) throw delErr;
                        currentDetailOrder.delivery_company = newCourier;
                        currentDetailOrder.tracking_number = newTracking;
                        updateDetailTrackingLookupLink(newCourier, newTracking);
                    }

                    if (newStatus !== oldStatus) {
                        const updated = await updateHomepageOrderStatus(orderId, newStatus);
                        if (updated) {
                            currentDetailOrder.status = newStatus;
                            const stStyle = getOrderStatusStyle(newStatus);
                            const badge = document.getElementById('hodStatusBadge');
                            badge.textContent = stStyle.text;
                            badge.style.background = stStyle.bg;
                            badge.style.color = stStyle.color;
                        } else {
                            document.getElementById('hodStatusSelect').value = oldStatus;
                        }
                    } else if (deliveryChanged) {
                        alert('배송 정보(택배사/운송장 번호)가 저장되었습니다.');
                        await fetchHomepageOrders(true);
                    } else {
                        alert('변경된 내용이 없습니다.');
                    }
                } catch (err) {
                    alert('배송 정보 저장에 실패했습니다: ' + err.message);
                } finally {
                    saveDeliveryBtn.disabled = false;
                    saveDeliveryBtn.textContent = '저장';
                }
            });
        }

        const saveMemoBtn = document.getElementById('hodSaveMemoBtn');
        if (saveMemoBtn) {
            saveMemoBtn.addEventListener('click', async () => {
                if (!currentDetailOrder) return;
                const memoInput = document.getElementById('hodAdminMemoInput');
                const memoText = memoInput.value.trim();
                const savedMsg = document.getElementById('hodAdminMemoSavedMsg');

                saveMemoBtn.disabled = true;
                saveMemoBtn.textContent = '저장중...';

                try {
                    const updatedCustomerName = upsertOrderTag(currentDetailOrder.customer_name, 'ADMIN_MEMO', memoText);
                    let { error } = await db
                        .from('orders')
                        .update({
                            admin_memo: memoText || null,
                            customer_name: updatedCustomerName
                        })
                        .eq('id', currentDetailOrder.id);

                    if (error) {
                        const code = String(error.code || '');
                        const msg = String(error.message || '').toLowerCase();
                        if (code === 'PGRST204' || code === '42703' || msg.includes('schema cache') || msg.includes('does not exist')) {
                            const retry = await db
                                .from('orders')
                                .update({ customer_name: updatedCustomerName })
                                .eq('id', currentDetailOrder.id);
                            error = retry.error;
                        }
                    }

                    if (error) throw error;

                    currentDetailOrder.admin_memo = memoText || null;
                    currentDetailOrder.customer_name = updatedCustomerName;
                    document.getElementById('hodAdminMemoPrintText').textContent = memoText || '작성된 메모 없음';
                    if (savedMsg) {
                        savedMsg.style.display = 'inline-block';
                        setTimeout(() => { savedMsg.style.display = 'none'; }, 2500);
                    }
                    await fetchHomepageOrders(true);
                } catch (err) {
                    alert('관리자 메모 저장에 실패했습니다: ' + err.message);
                } finally {
                    saveMemoBtn.disabled = false;
                    saveMemoBtn.textContent = '메모 저장';
                }
            });
        }
    }

    // 통계 탭에서 펜 아이콘 클릭 시 이동 처리 전역 함수
    window.goToHomepageOrder = function(orderId) {
        switchAdminTab('tab-homepage-orders');
        const searchInput = document.getElementById('homepageOrderSearchInput');
        if (searchInput) {
            searchInput.value = orderId;
            searchInput.dispatchEvent(new Event('input'));
        }
    };

    // 전역 함수로 노출
    window.fetchHomepageOrders = fetchHomepageOrders;
    window.applyHomepageOrderFilters = applyHomepageOrderFilters;
    window.updateHomepageOrderStatus = updateHomepageOrderStatus;
    window.updateHomepageOrderTracking = updateHomepageOrderTracking;
    window.updateHomepageOrderCourier = updateHomepageOrderCourier;
    window.openHomepageOrderDetail = openHomepageOrderDetail;

    // 이벤트 리스너 바인딩
    const homepageOrderStatusFilter = document.getElementById('homepageOrderStatusFilter');
    const homepageOrderReceiptFilter = document.getElementById('homepageOrderReceiptFilter');
    const homepageOrderSearchInput = document.getElementById('homepageOrderSearchInput');

    if (homepageOrderStatusFilter) {
        homepageOrderStatusFilter.addEventListener('change', applyHomepageOrderFilters);
    }
    if (homepageOrderReceiptFilter) {
        homepageOrderReceiptFilter.addEventListener('change', applyHomepageOrderFilters);
    }
    if (homepageOrderSearchInput) {
        homepageOrderSearchInput.addEventListener('input', applyHomepageOrderFilters);
    }
});

// ==========================================
// 👤 일반 회원(Profiles) 상세 정보 및 수정
// ==========================================
window.openProfileEdit = async (id) => {
    const profileModal = document.getElementById('profileModal');
    const saveProfileMsg = document.getElementById('saveProfileMsg');
    if (!profileModal) return;

    if (saveProfileMsg) saveProfileMsg.textContent = '';

    const { data: p, error } = await db.from('profiles').select('*').eq('id', id).single();
    if (error || !p) {
        alert('회원 프로필 정보를 가져올 수 없습니다: ' + (error ? error.message : '존재하지 않는 회원'));
        return;
    }

    document.getElementById('profileEditId').value = p.id;
    document.getElementById('profileEditName').value = p.full_name || '';
    document.getElementById('profileEditEmail').value = p.email || '';
    document.getElementById('profileEditPhone').value = p.phone || '';
    document.getElementById('profileEditOrg').value = p.organization || '';
    document.getElementById('profileEditUserType').value = p.user_type || 'individual';
    document.getElementById('profileEditBizNumber').value = p.biz_number || '';
    document.getElementById('profileEditAddress').value = p.address || '';

    profileModal.style.display = 'flex';
};

document.addEventListener('DOMContentLoaded', () => {
    const profileModal = document.getElementById('profileModal');
    if (profileModal) {
        const closeBtn = document.getElementById('closeProfileModalBtn');
        const cancelBtn = document.getElementById('cancelProfileModalBtn');
        const saveBtn = document.getElementById('saveProfileBtn');

        if (closeBtn) closeBtn.addEventListener('click', () => profileModal.style.display = 'none');
        if (cancelBtn) cancelBtn.addEventListener('click', () => profileModal.style.display = 'none');

        if (saveBtn) {
            saveBtn.addEventListener('click', async () => {
                const id = document.getElementById('profileEditId').value;
                const name = document.getElementById('profileEditName').value.trim();
                const phone = document.getElementById('profileEditPhone').value.trim();
                const org = document.getElementById('profileEditOrg').value.trim();
                const userType = document.getElementById('profileEditUserType').value;
                const bizNum = document.getElementById('profileEditBizNumber').value.trim();
                const address = document.getElementById('profileEditAddress').value.trim();
                const msgDiv = document.getElementById('saveProfileMsg');

                if (!name) {
                    if (msgDiv) msgDiv.textContent = '성함을 입력해 주세요.';
                    return;
                }

                saveBtn.textContent = '저장 중...';
                saveBtn.disabled = true;

                const { error } = await db.from('profiles').update({
                    full_name: name,
                    phone: phone,
                    organization: org,
                    user_type: userType,
                    biz_number: bizNum,
                    address: address,
                    updated_at: new Date().toISOString()
                }).eq('id', id);

                saveBtn.textContent = '저장하기';
                saveBtn.disabled = false;

                if (error) {
                    if (msgDiv) msgDiv.textContent = '저장 실패: ' + error.message;
                } else {
                    alert('프로필이 성공적으로 수정되었습니다.');
                    profileModal.style.display = 'none';
                    if (typeof fetchProfiles === 'function') fetchProfiles();
                }
            });
        }
    }
});

// ==========================================
// 🎟️ [신규] 쿠폰 & 포인트 설정 관리 모듈
// ==========================================
let globalCouponsList = [];

function getAdminManagerName() {
    if (typeof loggedInUser !== 'undefined' && loggedInUser) {
        return loggedInUser.full_name || loggedInUser.email || '관리자';
    }
    return '관리자';
}

function syncAdminManagerInputs() {
    const mgrName = getAdminManagerName();
    const input1 = document.getElementById('inputSignupPointManager');
    const input2 = document.getElementById('inputAdjustManager');
    if (input1) input1.value = mgrName;
    if (input2) input2.value = mgrName;
}

window.initCouponsTab = async function() {
    syncAdminManagerInputs();
    await loadSignupPointsAdmin();
    await loadCouponsAdmin();
    await loadUserPointsAdmin();
    await loadPointLogsAdmin();
    setupCouponsTabEvents();
};

// 1. 회원가입 기본 적립금 로드
async function loadSignupPointsAdmin() {
    try {
        const { data } = await db.from('site_configs').select('value').eq('key', 'signup_points').single();
        const pts = data ? (parseInt(data.value, 10) || 5000) : 5000;
        const inputEl = document.getElementById('inputSignupPoints');
        const summaryEl = document.getElementById('summarySignupPoints');
        if (inputEl) inputEl.value = pts;
        if (summaryEl) summaryEl.innerText = pts.toLocaleString() + ' P';
    } catch (err) {
        console.error('loadSignupPointsAdmin error:', err);
    }
}

// 2. 발급 쿠폰 목록 로드
window.loadCouponsAdmin = async function() {
    const tableBody = document.getElementById('couponTableBody');
    const summaryCoupons = document.getElementById('summaryTotalCoupons');
    if (tableBody) tableBody.innerHTML = '<tr><td colspan="7" class="empty-state">쿠폰 목록 로딩 중...</td></tr>';

    try {
        const { data, error } = await db.from('site_configs').select('value').eq('key', 'coupons').single();
        if (error && error.code !== 'PGRST116') throw error;
        globalCouponsList = data && Array.isArray(data.value) ? data.value : [
            {
                id: 'CPN_WELCOME5000',
                name: '신규 회원가입 축하 할인 쿠폰',
                code: 'WELCOME5000',
                discount_value: 5000,
                min_order: 0,
                expiration_date: '2027-12-31',
                is_active: true,
                created_at: new Date().toISOString().split('T')[0]
            }
        ];

        // 기본 데이터인 경우 DB 저장 시도
        if (!data) {
            await db.from('site_configs').upsert({ key: 'coupons', value: globalCouponsList });
        }

        if (summaryCoupons) summaryCoupons.innerText = globalCouponsList.length.toLocaleString() + ' 개';
        renderCouponsTableAdmin(globalCouponsList);
    } catch (err) {
        console.error('loadCouponsAdmin error:', err);
        if (tableBody) tableBody.innerHTML = '<tr><td colspan="7" class="empty-state">쿠폰 목록을 불러오지 못했습니다.</td></tr>';
    }
};

function renderCouponsTableAdmin(coupons) {
    const tableBody = document.getElementById('couponTableBody');
    if (!tableBody) return;

    if (coupons.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="7" class="empty-state">등록된 쿠폰이 없습니다. 새로운 쿠폰을 생성해 보세요.</td></tr>';
        return;
    }

    const nowStr = new Date().toISOString().split('T')[0];
    let html = '';

    coupons.forEach(cp => {
        const isExpired = cp.expiration_date && cp.expiration_date < nowStr;
        const statusBadge = isExpired
            ? '<span style="background:#fee2e2; color:#dc2626; padding:3px 8px; border-radius:12px; font-size:0.75rem; font-weight:700;">만료됨</span>'
            : (cp.is_active
                ? '<span style="background:#dcfce7; color:#16a34a; padding:3px 8px; border-radius:12px; font-size:0.75rem; font-weight:700;">사용 가능</span>'
                : '<span style="background:#f3f4f6; color:#6b7280; padding:3px 8px; border-radius:12px; font-size:0.75rem; font-weight:700;">비활성</span>');

        html += `
            <tr>
                <td style="font-weight:700; color:#2980b9;">${cp.code}</td>
                <td style="font-weight:600;">${cp.name}</td>
                <td style="font-weight:700; color:#27ae60;">${(cp.discount_value || 0).toLocaleString()}원</td>
                <td style="color:#666;">${(cp.min_order || 0).toLocaleString()}원 이상</td>
                <td style="font-size:0.85rem; color:#555;">${cp.expiration_date || '제한 없음'}</td>
                <td>${statusBadge}</td>
                <td>
                    <button class="btn-secondary" style="padding:4px 8px; font-size:0.75rem; color:#dc2626; border-color:#fca5a5; background:#fff5f5;" onclick="deleteCouponAdmin('${cp.id}')">
                        <i class="fa-solid fa-trash-can"></i> 삭제
                    </button>
                </td>
            </tr>
        `;
    });

    tableBody.innerHTML = html;
}

window.deleteCouponAdmin = async function(couponId) {
    if (!confirm('이 쿠폰을 삭제하시겠습니까?')) return;

    globalCouponsList = globalCouponsList.filter(c => c.id !== couponId);
    const { error } = await db.from('site_configs').upsert({ key: 'coupons', value: globalCouponsList });

    if (error) {
        alert('쿠폰 삭제 실패: ' + error.message);
    } else {
        alert('쿠폰이 성공적으로 삭제되었습니다.');
        loadCouponsAdmin();
    }
};

// 3. 회원별 보유 포인트 조회 및 셀렉터 셋팅
async function loadUserPointsAdmin() {
    const userSelect = document.getElementById('selectAdjustUser');
    const summaryUserPoints = document.getElementById('summaryTotalUserPoints');

    if (!userSelect) return;
    userSelect.innerHTML = '<option value="">회원 목록 불러오는 중...</option>';

    try {
        // 1. site_configs에서 포인트 오버라이드 맵 로드
        let pointOverrides = {};
        try {
            const { data: configData } = await db.from('site_configs').select('value').eq('key', 'user_points').single();
            if (configData && configData.value) pointOverrides = configData.value;
        } catch (cErr) {
            console.log('user_points config check:', cErr);
        }

        // 2. profiles 테이블 안전 전체 조회 (컬럼 명시 오류 방지)
        let profiles = [];
        let { data, error } = await db.from('profiles').select('*');
        if (error) {
            console.warn('profiles select * failed, trying basic select:', error);
            const { data: basicData } = await db.from('profiles').select('id, full_name, email, phone');
            if (basicData) profiles = basicData;
        } else if (data) {
            profiles = data;
        }

        // 만약 profiles 테이블이 비어있다면 기관/B2B 회원(users) 테이블에서도 추가 조회
        if (!profiles || profiles.length === 0) {
            try {
                const { data: uData } = await db.from('users').select('id, institution_name, manager_name, email, phone');
                if (uData && uData.length > 0) {
                    profiles = uData.map(u => ({
                        id: u.id,
                        full_name: u.institution_name || u.manager_name || '기관회원',
                        email: u.email,
                        phone: u.phone
                    }));
                }
            } catch (uErr) {
                console.warn('users table check:', uErr);
            }
        }

        let totalPts = 0;
        let optionsHtml = '<option value="">-- 회원을 선택하세요 --</option>';

        if (profiles && profiles.length > 0) {
            for (const p of profiles) {
                let pts = (typeof window.getUserPoints === 'function')
                    ? await window.getUserPoints(p.id)
                    : (pointOverrides[p.id] !== undefined ? pointOverrides[p.id] : (p.points ?? 5000));
                
                totalPts += pts;
                const nameStr = p.full_name || p.name || '이름없음';
                const contactStr = p.email || p.phone || '연락처없음';
                const label = `${nameStr} (${contactStr}) - 현재: ${pts.toLocaleString()} P`;
                optionsHtml += `<option value="${p.id}" data-points="${pts}">${label}</option>`;
            }
        } else {
            optionsHtml = '<option value="">가입된 회원이 없습니다.</option>';
        }

        userSelect.innerHTML = optionsHtml;
        if (summaryUserPoints) summaryUserPoints.innerText = totalPts.toLocaleString() + ' P';
    } catch (err) {
        console.error('loadUserPointsAdmin error:', err);
        if (userSelect) userSelect.innerHTML = '<option value="">회원 목록 불러오기 실패 (다시 시도해 주세요)</option>';
    }
}

// 3-2. 포인트 변경 이력 로그 로드 및 렌더링
window.loadPointLogsAdmin = async function() {
    const tBody = document.getElementById('pointLogsTableBody');
    if (!tBody) return;
    tBody.innerHTML = '<tr><td colspan="6" class="empty-state">로그 불러오는 중...</td></tr>';

    try {
        const { data } = await db.from('site_configs').select('value').eq('key', 'point_logs').single();
        const logs = data && Array.isArray(data.value) ? data.value : [];

        if (logs.length === 0) {
            tBody.innerHTML = '<tr><td colspan="6" class="empty-state">등록된 포인트 변경 이력 로그가 없습니다.</td></tr>';
            return;
        }

        let html = '';
        logs.forEach(log => {
            const isSignupConfig = log.type && log.type.includes('기본');
            const isAdd = log.type && (log.type.includes('지급') || log.type.includes('추가'));
            
            const badge = isSignupConfig
                ? '<span style="background:#e0f2fe; color:#0369a1; padding:2px 8px; border-radius:12px; font-weight:700; font-size:0.78rem;">기본 적립금 설정</span>'
                : (isAdd
                    ? '<span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:12px; font-weight:700; font-size:0.78rem;">수동 지급 (+)</span>'
                    : '<span style="background:#fee2e2; color:#b91c1c; padding:2px 8px; border-radius:12px; font-weight:700; font-size:0.78rem;">수동 차감 (-)</span>');

            html += `
                <tr>
                    <td style="font-size:0.82rem; color:#666; font-weight:600;">${log.timestamp}</td>
                    <td>${badge}</td>
                    <td style="font-weight:600; color:#333;">${log.target || '-'}</td>
                    <td style="font-weight:700; color:#27ae60;">${log.details || '-'}</td>
                    <td style="font-size:0.85rem; color:#555;">${log.reason || '-'}</td>
                    <td><span style="background:#f3e8ff; color:#6b21a8; padding:3px 10px; border-radius:12px; font-weight:bold; font-size:0.8rem;"><i class="fa-solid fa-user-check"></i> ${log.manager || '알 수 없음'}</span></td>
                </tr>
            `;
        });

        tBody.innerHTML = html;
    } catch (err) {
        console.error('loadPointLogsAdmin error:', err);
        tBody.innerHTML = '<tr><td colspan="6" class="empty-state">로그를 불러오지 못했습니다.</td></tr>';
    }
};

async function addPointLogAdmin(newLog) {
    try {
        const { data } = await db.from('site_configs').select('value').eq('key', 'point_logs').single();
        const logs = data && Array.isArray(data.value) ? data.value : [];
        logs.unshift(newLog); // 최신순 정렬
        await db.from('site_configs').upsert({ key: 'point_logs', value: logs });
    } catch (err) {
        console.error('addPointLogAdmin error:', err);
    }
}

// 4. 이벤트 연결
let couponsEventsBound = false;
function setupCouponsTabEvents() {
    if (couponsEventsBound) return;
    couponsEventsBound = true;

    // 회원가입 포인트 저장
    const formSignupPts = document.getElementById('formSignupPoints');
    if (formSignupPts) {
        formSignupPts.addEventListener('submit', async (e) => {
            e.preventDefault();
            const val = parseInt(document.getElementById('inputSignupPoints').value || '5000', 10);
            const managerName = getAdminManagerName();

            const { error } = await db.from('site_configs').upsert({ key: 'signup_points', value: val });
            if (error) {
                alert('설정 저장 실패: ' + error.message);
            } else {
                const nowStr = new Date().toLocaleString('ko-KR');
                await addPointLogAdmin({
                    id: 'LOG_' + Date.now(),
                    timestamp: nowStr,
                    type: '기본 적립금 설정',
                    target: '전체 신규 회원',
                    details: `기본 지급 적립금 ${val.toLocaleString()} P 로 변경`,
                    reason: '신규 가입 기본 적립금 정책 수정',
                    manager: managerName
                });

                alert(`회원가입 기본 지급 포인트가 ${val.toLocaleString()} P로 저장되었습니다.\n(작업 담당자: ${managerName})`);
                syncAdminManagerInputs();
                loadSignupPointsAdmin();
                loadPointLogsAdmin();
            }
        });
    }

    // 회원 포인트 수동 조정 / 지급 기능
    const formAdjust = document.getElementById('formAdjustUserPoint');
    if (formAdjust) {
        formAdjust.addEventListener('submit', async (e) => {
            e.preventDefault();
            const userId = document.getElementById('selectAdjustUser').value;
            const adjustType = document.getElementById('selectAdjustType').value;
            const amount = parseInt(document.getElementById('inputAdjustAmount').value || '0', 10);
            const reason = document.getElementById('inputAdjustReason').value.trim() || '관리자 수동 조정';
            const managerName = getAdminManagerName();

            if (!userId || amount <= 0) {
                alert('대상 회원과 유효한 포인트 금액을 선택하세요.');
                return;
            }

            const userSelect = document.getElementById('selectAdjustUser');
            const selectedOpt = userSelect.options[userSelect.selectedIndex];
            const targetLabel = selectedOpt.text ? selectedOpt.text.split(' - 현재:')[0] : '회원';
            const currentPts = parseInt(selectedOpt.dataset.points || '5000', 10);

            const delta = adjustType === 'add' ? amount : -amount;
            const finalPts = Math.max(0, currentPts + delta);

            // 1) window.setUserPoints 전역 통합 함수로 동기화 저장
            if (typeof window.setUserPoints === 'function') {
                await window.setUserPoints(userId, finalPts);
            } else {
                try {
                    await db.from('profiles').update({ points: finalPts }).eq('id', userId);
                } catch (e) {}
                try {
                    const { data: configData } = await db.from('site_configs').select('value').eq('key', 'user_points').single();
                    const userPointsMap = configData && configData.value ? configData.value : {};
                    userPointsMap[userId] = finalPts;
                    await db.from('site_configs').upsert({ key: 'user_points', value: userPointsMap });
                } catch (e) {}
            }

            const nowStr = new Date().toLocaleString('ko-KR');
            await addPointLogAdmin({
                id: 'LOG_' + Date.now(),
                timestamp: nowStr,
                type: adjustType === 'add' ? '수동 지급 (+)' : '수동 차감 (-)',
                target: targetLabel,
                details: `${adjustType === 'add' ? '+' : '-'}${amount.toLocaleString()} P (최종 보유: ${finalPts.toLocaleString()} P)`,
                reason: reason,
                manager: managerName
            });

            alert(`[성공] 회원 포인트가 ${adjustType === 'add' ? '추가' : '차감'}되었습니다!\n- 최종 보유 포인트: ${finalPts.toLocaleString()} P\n- 담당자: ${managerName}`);
            formAdjust.reset();
            syncAdminManagerInputs();
            await loadUserPointsAdmin();
            await loadPointLogsAdmin();
        });
    }
}

