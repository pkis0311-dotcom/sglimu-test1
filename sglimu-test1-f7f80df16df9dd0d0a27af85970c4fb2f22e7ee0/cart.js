// cart.js - 장바구니 로직 처리

// 나이스페이 결제창 SDK 스크립트 즉시 로드 (onload 시점 이전에 정의하기 위함)
(function() {
    if (window.goPay) return;
    const script = document.createElement('script');
    script.src = 'https://web.nicepay.co.kr/v3/webstd/js/nicepay-3.0.js';
    script.type = 'text/javascript';
    script.charset = 'utf-8';
    document.head.appendChild(script);
})();

// NICEPAY 연동에 필요한 헬퍼 함수들
function getEdiDate() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${yyyy}${mm}${dd}${hh}${min}${ss}`;
}

async function sha256(message) {
    const msgBuffer = new TextEncoder().encode(message);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    return hashHex;
}

// 전역 포인트 헬퍼 안전 초기화 (auth.js 로딩 전 방어)
if (typeof window.getUserPoints !== 'function') {
    window.getUserPoints = async function(userId) {
        if (!userId) return 5000;
        try {
            if (window.supabase) {
                const { data } = await window.supabase.from('site_configs').select('value').eq('key', 'user_points').single();
                if (data && data.value && typeof data.value === 'object' && data.value[userId] !== undefined) {
                    return parseInt(data.value[userId], 10);
                }
            }
        } catch (e) {}
        const localPts = localStorage.getItem(`user_pts_${userId}`);
        return localPts !== null ? parseInt(localPts, 10) : 5000;
    };
}
if (typeof window.setUserPoints !== 'function') {
    window.setUserPoints = async function(userId, newPoints) {
        if (!userId) return 5000;
        const finalPts = Math.max(0, parseInt(newPoints, 10) || 0);
        localStorage.setItem(`user_pts_${userId}`, finalPts);
        try {
            if (window.supabase) {
                const { data: configData } = await window.supabase.from('site_configs').select('value').eq('key', 'user_points').single();
                const userPointsMap = (configData && configData.value && typeof configData.value === 'object') ? configData.value : {};
                userPointsMap[userId] = finalPts;
                await window.supabase.from('site_configs').upsert({ key: 'user_points', value: userPointsMap });
            }
        } catch (e) {}
        return finalPts;
    };
}

// 결제 대상 품목을 조회하는 헬퍼 함수 (바로구매 vs 장바구니 결제 분기 지원)
function getCheckoutItems() {
    if (sessionStorage.getItem('is_direct_buy') === 'true') {
        const directItem = sessionStorage.getItem('direct_buy_item');
        if (directItem) {
            try {
                const parsed = JSON.parse(directItem);
                return Array.isArray(parsed) ? parsed : [parsed];
            } catch (e) {
                console.error('Failed to parse direct buy item:', e);
            }
        }
    }
    return getCart();
}

// 쿠폰 & 포인트 실시간 계산 글로벌 변수 및 헬퍼 함수
let checkoutRawTotal = 0;
let checkoutUserMaxPoints = 0;
let checkoutSelectedCouponDisc = 0;

window.initCheckoutDiscountUI = async function(totalAmount) {
    checkoutRawTotal = totalAmount;
    checkoutSelectedCouponDisc = 0;

    const MIN_BENEFIT_ORDER_AMOUNT = 30000;
    const isBenefitAllowed = checkoutRawTotal >= MIN_BENEFIT_ORDER_AMOUNT;

    const pointInputEl = document.getElementById('checkoutPointInput');
    const couponSelectEl = document.getElementById('checkoutCouponSelect');
    const couponNoticeEl = document.getElementById('checkoutCouponNotice');
    const userPointsEl = document.getElementById('checkoutUserPoints');
    const subtotalEl = document.getElementById('checkoutSubtotalPrice');
    const discountEl = document.getElementById('checkoutDiscountPrice');
    const totalEl = document.getElementById('checkoutTotalPrice');
    const btnUseAllPoints = document.getElementById('btnUseAllPoints');

    if (pointInputEl) {
        pointInputEl.value = 0;
        if (!isBenefitAllowed) {
            pointInputEl.disabled = true;
            pointInputEl.style.background = '#f3f4f6';
            pointInputEl.style.cursor = 'not-allowed';
            pointInputEl.placeholder = '3만원 이상 시 사용';
        } else {
            pointInputEl.disabled = false;
            pointInputEl.style.background = '#fff';
            pointInputEl.style.cursor = 'text';
            pointInputEl.placeholder = '0';
        }
    }

    if (btnUseAllPoints) {
        if (!isBenefitAllowed) {
            btnUseAllPoints.disabled = true;
            btnUseAllPoints.style.opacity = '0.5';
            btnUseAllPoints.style.cursor = 'not-allowed';
        } else {
            btnUseAllPoints.disabled = false;
            btnUseAllPoints.style.opacity = '1';
            btnUseAllPoints.style.cursor = 'pointer';
        }
    }
    
    if (couponSelectEl) {
        couponSelectEl.value = '';
        if (!isBenefitAllowed) {
            couponSelectEl.disabled = true;
            couponSelectEl.style.background = '#f3f4f6';
            couponSelectEl.style.cursor = 'not-allowed';
            couponSelectEl.innerHTML = `<option value="">3만원 이상 결제 시 사용 가능 (현재 ${checkoutRawTotal.toLocaleString()}원)</option>`;
        } else {
            couponSelectEl.disabled = false;
            couponSelectEl.style.background = '#fff';
            couponSelectEl.style.cursor = 'pointer';
            couponSelectEl.innerHTML = `<option value="">적용 가능한 쿠폰 선택 (선택 안 함)</option>`;
        }
    }

    if (couponNoticeEl) {
        if (!isBenefitAllowed) {
            couponNoticeEl.innerHTML = `<span style="color:#dc2626; font-weight:600;"><i class="fa-solid fa-triangle-exclamation"></i> 3만원 이상 결제 시 포인트 및 쿠폰 사용이 가능합니다. (현재: ${checkoutRawTotal.toLocaleString()}원)</span>`;
        } else {
            couponNoticeEl.innerHTML = `<span style="color:#166534;"><i class="fa-solid fa-circle-check"></i> 3만원 이상 결제 조건 충족 (포인트 & 쿠폰 사용 가능)</span>`;
        }
    }

    function recalcCheckoutTotals() {
        let usedPts = parseInt(pointInputEl?.value || '0', 10);
        if (isNaN(usedPts) || usedPts < 0) usedPts = 0;

        if (!isBenefitAllowed) {
            usedPts = 0;
            checkoutSelectedCouponDisc = 0;
            if (pointInputEl) {
                pointInputEl.value = 0;
                pointInputEl.disabled = true;
                pointInputEl.style.background = '#f3f4f6';
            }
            if (btnUseAllPoints) {
                btnUseAllPoints.disabled = true;
                btnUseAllPoints.style.opacity = '0.5';
                btnUseAllPoints.style.cursor = 'not-allowed';
            }
            if (couponSelectEl) {
                couponSelectEl.value = '';
                couponSelectEl.disabled = true;
                couponSelectEl.style.background = '#f3f4f6';
            }
        } else {
            if (pointInputEl) {
                pointInputEl.disabled = false;
                pointInputEl.style.background = '#fff';
            }
            if (btnUseAllPoints) {
                btnUseAllPoints.disabled = false;
                btnUseAllPoints.style.opacity = '1';
                btnUseAllPoints.style.cursor = 'pointer';
            }
            if (usedPts > checkoutUserMaxPoints) {
                usedPts = checkoutUserMaxPoints;
                if (pointInputEl) pointInputEl.value = usedPts;
            }
            const maxDiscountForPoints = Math.max(0, checkoutRawTotal - checkoutSelectedCouponDisc);
            if (usedPts > maxDiscountForPoints) {
                usedPts = maxDiscountForPoints;
                if (pointInputEl) pointInputEl.value = usedPts;
            }
        }

        const totalDisc = checkoutSelectedCouponDisc + usedPts;
        const finalPay = Math.max(0, checkoutRawTotal - totalDisc);

        if (subtotalEl) subtotalEl.innerText = checkoutRawTotal.toLocaleString() + '원';
        if (discountEl) discountEl.innerText = '-' + totalDisc.toLocaleString() + '원';
        if (totalEl) totalEl.innerText = finalPay.toLocaleString() + '원';
    }

    if (pointInputEl) {
        pointInputEl.oninput = () => {
            if (!isBenefitAllowed) {
                pointInputEl.value = 0;
                alert('포인트 사용은 주문 금액 3만원 이상 결제 시에만 가능합니다.');
                recalcCheckoutTotals();
                return;
            }
            recalcCheckoutTotals();
        };
    }
    if (btnUseAllPoints) {
        btnUseAllPoints.onclick = (e) => {
            e.preventDefault();
            if (!isBenefitAllowed) {
                alert('포인트 사용은 주문 금액 3만원 이상 결제 시에만 가능합니다.');
                return;
            }
            const maxPossible = Math.min(checkoutUserMaxPoints, Math.max(0, checkoutRawTotal - checkoutSelectedCouponDisc));
            if (pointInputEl) pointInputEl.value = maxPossible;
            recalcCheckoutTotals();
        };
    }
    if (couponSelectEl) {
        couponSelectEl.onchange = () => {
            if (!isBenefitAllowed) {
                alert('쿠폰은 주문 금액 3만원 이상 결제 시에만 선택할 수 있습니다.');
                couponSelectEl.value = '';
                checkoutSelectedCouponDisc = 0;
                recalcCheckoutTotals();
                return;
            }
            const selVal = couponSelectEl.value;
            if (!selVal) {
                checkoutSelectedCouponDisc = 0;
            } else {
                const opt = couponSelectEl.options[couponSelectEl.selectedIndex];
                checkoutSelectedCouponDisc = parseInt(opt.dataset.discount || '0', 10);
            }
            recalcCheckoutTotals();
        };
    }

    recalcCheckoutTotals();

    // 포인트 및 유저 정보 / 쿠폰 목록 비동기 조회
    if (window.supabase) {
        try {
            const { data: { user } } = await window.supabase.auth.getUser();
            if (user) {
                let userPts = 5000;
                if (typeof window.getUserPoints === 'function') {
                    userPts = await window.getUserPoints(user.id);
                } else {
                    const localPts = localStorage.getItem(`user_pts_${user.id}`);
                    userPts = localPts !== null ? parseInt(localPts, 10) : 5000;
                }

                checkoutUserMaxPoints = userPts;
                if (userPointsEl) userPointsEl.innerText = checkoutUserMaxPoints.toLocaleString() + ' P';
                recalcCheckoutTotals();

                // 쿠폰 목록
                const { data: couponsConfig } = await window.supabase.from('site_configs').select('value').eq('key', 'coupons').single();
                if (couponsConfig && Array.isArray(couponsConfig.value) && couponSelectEl) {
                    if (!isBenefitAllowed) {
                        couponSelectEl.disabled = true;
                        couponSelectEl.style.background = '#f3f4f6';
                        couponSelectEl.style.cursor = 'not-allowed';
                        couponSelectEl.innerHTML = `<option value="">3만원 이상 결제 시 쿠폰 선택 가능 (현재 ${checkoutRawTotal.toLocaleString()}원)</option>`;
                    } else {
                        const nowStr = new Date().toISOString().split('T')[0];
                        let cpHtml = '<option value="">적용 가능한 쿠폰 선택 (선택 안 함)</option>';
                        let countValid = 0;
                        couponsConfig.value.forEach(cp => {
                            if (cp.is_active && (!cp.expiration_date || cp.expiration_date >= nowStr)) {
                                const minOrder = cp.min_order || MIN_BENEFIT_ORDER_AMOUNT;
                                if (checkoutRawTotal >= minOrder) {
                                    const discVal = cp.discount_value || 0;
                                    cpHtml += `<option value="${cp.id}" data-discount="${discVal}">[${cp.code}] ${cp.name} (${discVal.toLocaleString()}원 할인)</option>`;
                                    countValid++;
                                }
                            }
                        });
                        if (countValid === 0) {
                            cpHtml = '<option value="">적용 가능한 쿠폰이 없습니다</option>';
                        }
                        couponSelectEl.innerHTML = cpHtml;
                        couponSelectEl.disabled = false;
                        couponSelectEl.style.background = '#fff';
                        couponSelectEl.style.cursor = 'pointer';
                    }
                }
            }
        } catch (err) {
            console.error('Failed to load discount info:', err);
        }
    }
};

// 전역 장바구니 팝업 HTML 템플릿 주입
document.addEventListener('DOMContentLoaded', async () => {
    // 결제 완료 후 리다이렉트 처리 확인 (URL 파라미터가 ?payment=success 인 경우)
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('payment') === 'success') {
        const tid = urlParams.get('tid') || urlParams.get('TxTid') || urlParams.get('TID') || localStorage.getItem('sg_limu_pending_tid');
        const pendingOrderId = urlParams.get('moid') || urlParams.get('Moid') || localStorage.getItem('sg_limu_pending_order');
        const pendingUsedPoints = parseInt(localStorage.getItem('sg_limu_pending_used_points') || '0', 10);
        const pendingUserId = localStorage.getItem('sg_limu_pending_user_id') || '';
        
        if (pendingOrderId && window.supabase) {
            const numId = parseInt(pendingOrderId, 10);
            if (!isNaN(numId)) {
                try {
                    const { data: ord } = await window.supabase.from('orders').select('id, customer_name, product_name').eq('id', numId).single();
                    if (ord) {
                        let currentName = ord.customer_name || '';
                        let usedPts = pendingUsedPoints;
                        let targetUid = pendingUserId;

                        // customer_name에서 USED_POINTS와 USER_ID 확인 (Fallback)
                        if (!usedPts && currentName.includes('||USED_POINTS:')) {
                            const mPts = currentName.match(/\|\|USED_POINTS:(\d+)/);
                            if (mPts) usedPts = parseInt(mPts[1], 10);
                        }
                        if (!targetUid && currentName.includes('||USER_ID:')) {
                            const mUid = currentName.match(/\|\|USER_ID:([^|]+)/);
                            if (mUid) targetUid = mUid[1];
                        }

                        // 포인트 차감 처리 (아직 차감 완료 표기가 없는 경우)
                        if (usedPts > 0 && !currentName.includes('||PTS_DEDUCTED')) {
                            const { data: { user } } = await window.supabase.auth.getUser();
                            const activeUid = (user && user.id) ? user.id : targetUid;
                            if (activeUid) {
                                const currPts = (typeof window.getUserPoints === 'function') 
                                    ? await window.getUserPoints(activeUid) 
                                    : 5000;
                                const newPts = Math.max(0, currPts - usedPts);
                                if (typeof window.setUserPoints === 'function') {
                                    await window.setUserPoints(activeUid, newPts);
                                } else {
                                    localStorage.setItem(`user_pts_${activeUid}`, newPts);
                                    try {
                                        const { data: configData } = await window.supabase.from('site_configs').select('value').eq('key', 'user_points').single();
                                        const userPointsMap = (configData && configData.value && typeof configData.value === 'object') ? configData.value : {};
                                        userPointsMap[activeUid] = newPts;
                                        await window.supabase.from('site_configs').upsert({ key: 'user_points', value: userPointsMap });
                                    } catch (e) {}
                                }

                                // 포인트 로그 기록
                                try {
                                    const { data: logCfg } = await window.supabase.from('site_configs').select('value').eq('key', 'point_logs').single();
                                    const logs = logCfg && Array.isArray(logCfg.value) ? logCfg.value : [];
                                    logs.unshift({
                                        id: 'LOG_' + Date.now(),
                                        timestamp: new Date().toLocaleString('ko-KR'),
                                        type: '결제 사용 (-)',
                                        target: `${currentName.split('||')[0]}`,
                                        details: `-${usedPts.toLocaleString()} P (최종 보유: ${newPts.toLocaleString()} P)`,
                                        reason: `온라인 결제 포인트 사용 (주문번호: #${numId})`,
                                        manager: '시스템(NICEPAY)'
                                    });
                                    await window.supabase.from('site_configs').upsert({ key: 'point_logs', value: logs });
                                } catch (le) {}
                            }
                            currentName += '||PTS_DEDUCTED';
                        }

                        const updateObj = { status: '준비중' };
                        if (tid) {
                            if (!currentName.includes('||TID:')) {
                                currentName += `||TID:${tid}`;
                            }
                            updateObj.tid = tid;
                        }
                        updateObj.customer_name = currentName;

                        const { error: updErr } = await window.supabase.from('orders').update(updateObj).eq('id', numId);
                        if (updErr && (updErr.code === 'PGRST204' || updErr.code === '42703' || String(updErr.message || '').toLowerCase().includes('schema cache'))) {
                            const legacyUpd = { status: '준비중', customer_name: currentName };
                            await window.supabase.from('orders').update(legacyUpd).eq('id', numId);
                        }
                        console.log('Order status, TID & point deduction updated successfully via client JS:', tid);
                    }
                } catch (err) {
                    console.error('Failed to update order on payment success:', err);
                }
            }
        }

        const isDirect = sessionStorage.getItem('is_direct_buy') === 'true';
        if (!isDirect) {
            localStorage.removeItem('sg_limu_cart'); // 장바구니 전체 결제였을 때만 카트 비우기
        }
        sessionStorage.removeItem('is_direct_buy');
        sessionStorage.removeItem('direct_buy_item');
        localStorage.removeItem('sg_limu_pending_order');
        localStorage.removeItem('sg_limu_pending_tid');
        localStorage.removeItem('sg_limu_pending_used_points');
        localStorage.removeItem('sg_limu_pending_user_id');
        alert('결제가 완료되었습니다. 주문해 주셔서 감사합니다!');
        
        // payment 파라미터만 제거하고 id 등 다른 파라미터는 온전히 보존
        const cleanParams = new URLSearchParams(window.location.search);
        cleanParams.delete('payment');
        cleanParams.delete('message');
        cleanParams.delete('tid');
        cleanParams.delete('moid');
        cleanParams.delete('Moid');
        const newSearch = cleanParams.toString();
        const newUrl = window.location.pathname + (newSearch ? '?' + newSearch : '');
        window.history.replaceState({}, document.title, newUrl);
    }

    // 1. 장바구니 UI 주입
    const cartHTML = `
        <div id="cartOverlay" class="slide-cart-overlay">
            <div class="slide-cart" id="slideCart">
                <div class="cart-header">
                    <h2><i class="fa-solid fa-cart-shopping"></i> 장바구니</h2>
                    <button class="close-cart" id="closeCartBtn">&times;</button>
                </div>
                <div class="cart-items" id="cartItemList">
                    <!-- 상품 목록 렌더링 영역 -->
                </div>
                <div class="cart-footer">
                    <div class="cart-total">
                        <span>총 결제금액</span>
                        <span id="cartTotalPrice">0원</span>
                    </div>
                    <button class="btn-checkout" id="btnCartCheckout">장바구니 결제하기</button>
                    <button class="btn-quote" id="btnCartQuote">견적서 자동 발행 (PDF)</button>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', cartHTML);

    // 1-2. 주문 정보 입력 모달 주입 (이메일 필드 추가)
    const checkoutHTML = `
        <div id="checkoutOverlay" class="auth-overlay" style="display:none; align-items:center; justify-content:center;">
            <div class="auth-modal" style="max-width:500px;">
                <div class="auth-close" id="closeCheckoutBtn">&times;</div>
                <div class="auth-content" style="max-height:85vh; overflow-y:auto;">
                    <div class="auth-header">
                        <h2><i class="fa-solid fa-credit-card"></i> 주문서 작성</h2>
                        <p>배송 정보를 입력해 주세요.</p>
                    </div>
                    <form id="checkoutForm">
                        <div class="auth-form-group">
                            <label>주문자 이름 *</label>
                            <input type="text" id="checkoutName" class="auth-input" placeholder="홍길동" required>
                        </div>
                        <div class="auth-form-group">
                            <label>연락처 *</label>
                            <input type="tel" id="checkoutPhone" class="auth-input" placeholder="010-0000-0000" required>
                        </div>
                        <div class="auth-form-group">
                            <label>이메일 주소 *</label>
                            <input type="email" id="checkoutEmail" class="auth-input" placeholder="example@email.com" required>
                        </div>
                        <div class="auth-form-group">
                            <label>소속 기관 / 학교명</label>
                            <input type="text" id="checkoutOrg" class="auth-input" placeholder="예: 시립도서관">
                        </div>
                        <div class="auth-form-group" style="margin-top: 10px; padding: 10px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px;">
                            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; margin: 0; font-weight: 600; color: #1e293b; font-size: 0.9rem;">
                                <input type="checkbox" id="checkoutSameAsOrderer" checked style="width: 16px; height: 16px; cursor: pointer;">
                                <span>수령인이 주문자와 동일합니다 (학교/기관 대리 발주 시 해제)</span>
                            </label>
                        </div>
                        <div id="checkoutRecipientFields" style="display: none; padding: 12px; margin-bottom: 14px; background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 6px;">
                            <div class="auth-form-group" style="margin-bottom: 10px;">
                                <label>수령인 이름 (받는 분) *</label>
                                <input type="text" id="checkoutRecipientName" class="auth-input" placeholder="예: 김사서 선생님 / 도서관 행정실">
                            </div>
                            <div class="auth-form-group" style="margin-bottom: 0;">
                                <label>수령인 연락처 *</label>
                                <input type="tel" id="checkoutRecipientPhone" class="auth-input" placeholder="010-0000-0000">
                            </div>
                        </div>
                        <div class="auth-form-group">
                            <label>배송지 주소 *</label>
                            <div style="display: flex; gap: 8px; margin-bottom: 8px;">
                                <input type="text" id="checkoutAddress" class="auth-input" placeholder="배송지를 검색하세요" required readonly style="background: #f7f9fa; cursor: pointer;">
                                <button type="button" id="btnSearchAddressCheckout" class="auth-submit-btn" style="width: auto; margin-top: 0; padding: 0 15px; font-size: 0.85rem; white-space: nowrap;">주소 검색</button>
                            </div>
                            <input type="text" id="checkoutAddressDetail" class="auth-input" placeholder="상세 주소를 입력하세요" required>
                        </div>
                        <div class="auth-form-group">
                            <label>배송 요청사항 / 비고 (선택)</label>
                            <input type="text" id="checkoutMemo" class="auth-input" placeholder="예: 문 앞 배송, 부재 시 행정실 연락, 세금계산서 발행 요청 등">
                        </div>
                        <div class="payment-method-container">
                            <label>결제 수단 *</label>
                            <div class="payment-method-options" id="paymentMethodOptions">
                                <label class="method-option active" data-method="CARD">
                                    <input type="radio" name="paymentMethod" value="CARD" checked>
                                    <i class="fa-solid fa-credit-card"></i>
                                    <span>신용카드</span>
                                </label>
                                <label class="method-option" data-method="BANK">
                                    <input type="radio" name="paymentMethod" value="BANK">
                                    <i class="fa-solid fa-money-bill-transfer"></i>
                                    <span>계좌이체</span>
                                </label>
                                <label class="method-option" data-method="DIRECT_BANK">
                                    <input type="radio" name="paymentMethod" value="DIRECT_BANK">
                                    <i class="fa-solid fa-wallet"></i>
                                    <span>무통장입금</span>
                                </label>
                            </div>
                            <div id="directBankInfo" class="direct-bank-info" style="display: none;">
                                <p><strong>무통장 입금 안내</strong></p>
                                <p>● 입금계좌: <strong>기업은행 096-058709-04-010</strong></p>
                                <p>● 예금주: <strong>주식회사에스지라이뮤</strong></p>
                                <p>● 주문자명으로 입금해 주셔야 빠른 확인이 가능합니다.</p>
                            </div>
                            <div id="checkoutCardReceiptNotice" style="margin-top:8px; font-size:0.78rem; color:#64748b; background:#f8fafc; padding:8px 10px; border-radius:6px; border:1px solid #e2e8f0;">
                                <i class="fa-solid fa-circle-info" style="color:#3b82f6;"></i> 신용카드 결제 시 카드 매출전표가 자동 발급됩니다. (세금계산서 중복 발행 불가)
                            </div>
                            <div id="checkoutBankReceiptSection" style="display: none; margin-top: 10px; padding: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px;">
                                <label style="display:block; font-size:0.85rem; font-weight:700; color:#1e293b; margin-bottom:8px;">
                                    <i class="fa-solid fa-file-invoice-dollar" style="color:#0284c7;"></i> 지출증빙 서류 신청 (계좌이체 / 무통장입금)
                                </label>
                                <div style="display:flex; gap:12px; flex-wrap:wrap; font-size:0.85rem; margin-bottom:6px;">
                                    <label style="display:flex; align-items:center; gap:5px; cursor:pointer; font-weight:500;">
                                        <input type="radio" name="checkoutReceiptType" value="none" checked> 신청 안 함
                                    </label>
                                    <label style="display:flex; align-items:center; gap:5px; cursor:pointer; font-weight:600; color:#0369a1;">
                                        <input type="radio" name="checkoutReceiptType" value="tax_invoice"> 세금계산서
                                    </label>
                                    <label style="display:flex; align-items:center; gap:5px; cursor:pointer; font-weight:600; color:#047857;">
                                        <input type="radio" name="checkoutReceiptType" value="cash_receipt"> 현금영수증
                                    </label>
                                </div>
                                <div id="checkoutTaxInvoiceFields" style="display:none; margin-top:10px; padding-top:10px; border-top:1px dashed #cbd5e1;">
                                    <div class="auth-form-group" style="margin-bottom:8px;">
                                        <label style="font-size:0.8rem;">사업자등록번호 *</label>
                                        <input type="text" id="checkoutReceiptBizNum" class="auth-input" placeholder="000-00-00000" style="margin:0;">
                                    </div>
                                    <div class="auth-form-group" style="margin-bottom:8px;">
                                        <label style="font-size:0.8rem;">상호 / 기관명 *</label>
                                        <input type="text" id="checkoutReceiptCompany" class="auth-input" placeholder="예: 주식회사 OO 또는 OO초등학교" style="margin:0;">
                                    </div>
                                    <div class="auth-form-group" style="margin-bottom:8px;">
                                        <label style="font-size:0.8rem;">대표자명 (선택)</label>
                                        <input type="text" id="checkoutReceiptCeo" class="auth-input" placeholder="대표자 성함" style="margin:0;">
                                    </div>
                                    <div class="auth-form-group" style="margin-bottom:0;">
                                        <label style="font-size:0.8rem;">세금계산서 수신 이메일 *</label>
                                        <input type="email" id="checkoutReceiptEmail" class="auth-input" placeholder="tax@example.com" style="margin:0;">
                                    </div>
                                </div>
                                <div id="checkoutCashReceiptFields" style="display:none; margin-top:10px; padding-top:10px; border-top:1px dashed #cbd5e1;">
                                    <div class="auth-form-group" style="margin-bottom:8px;">
                                        <label style="font-size:0.8rem;">발급 용도</label>
                                        <select id="checkoutReceiptCashUsage" class="auth-input" style="margin:0; padding:7px 10px; font-size:0.85rem; background:#fff;">
                                            <option value="소득공제">개인 소득공제용 (휴대폰번호)</option>
                                            <option value="지출증빙">사업자 지출증빙용 (사업자번호)</option>
                                        </select>
                                    </div>
                                    <div class="auth-form-group" style="margin-bottom:0;">
                                        <label style="font-size:0.8rem;">발급 번호 (휴대폰 또는 사업자번호) *</label>
                                        <input type="text" id="checkoutReceiptCashNum" class="auth-input" placeholder="010-0000-0000 또는 사업자번호" style="margin:0;">
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div class="discount-section" style="margin-top:15px; padding:12px; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; font-size:0.9rem;">
                            <div style="font-weight:700; color:#166534; margin-bottom:8px; display:flex; align-items:center; gap:6px;">
                                <i class="fa-solid fa-coins" style="color:#eab308;"></i> 포인트 / 쿠폰 혜택 적용
                            </div>
                            <div style="display:flex; flex-direction:column; gap:10px;">
                                <div>
                                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; font-size:0.8rem; color:#374151;">
                                        <span>보유 포인트: <strong id="checkoutUserPoints" style="color:#15803d;">0 P</strong></span>
                                        <button type="button" id="btnUseAllPoints" style="background:#16a34a; color:#fff; border:none; padding:2px 8px; border-radius:4px; font-size:0.75rem; cursor:pointer;">전액 사용</button>
                                    </div>
                                    <div style="display:flex; align-items:center; gap:6px;">
                                        <input type="number" id="checkoutPointInput" class="auth-input" placeholder="0" min="0" value="0" style="margin:0; text-align:right; font-weight:600;">
                                        <span style="font-weight:600; color:#4b5563;">P</span>
                                    </div>
                                </div>
                                <div>
                                    <label style="font-size:0.8rem; color:#374151; display:block; margin-bottom:4px;">쿠폰 선택</label>
                                    <select id="checkoutCouponSelect" class="auth-input" style="margin:0; padding:6px 10px; font-size:0.85rem; background:#fff;">
                                        <option value="">적용 가능한 쿠폰 선택 (선택 안 함)</option>
                                    </select>
                                    <div id="checkoutCouponNotice" style="font-size:0.75rem; margin-top:4px;"></div>
                                </div>
                            </div>
                        </div>
                        <div class="checkout-product-info-box" style="margin-top:20px; padding:12px; background:#f8f9fa; border-radius:6px; font-size:0.9rem; border:1px solid #e9ecef;">
                            <div style="font-weight:600; margin-bottom:6px; color:#495057;">주문 상품 정보</div>
                            <div id="checkoutProductSummary" style="color:#212529; line-height:1.4;">-</div>
                        </div>
                        <div class="total-price-box" style="margin-top:20px; padding-top:15px; border-top:1px solid #eee; display:flex; flex-direction:column; gap:6px;">
                            <div style="display:flex; justify-content:space-between; font-size:0.9rem; color:#666;">
                                <span>주문 총 금액</span>
                                <span id="checkoutSubtotalPrice">0원</span>
                            </div>
                            <div style="display:flex; justify-content:space-between; font-size:0.9rem; color:#dc2626;">
                                <span>포인트 / 쿠폰 할인</span>
                                <span id="checkoutDiscountPrice">-0원</span>
                            </div>
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; padding-top:8px; border-top:1px dashed #ddd;">
                                <span style="font-weight:700; font-size:1.1rem;">최종 결제 금액</span>
                                <span id="checkoutTotalPrice" style="font-weight:800; font-size:1.5rem; color:var(--color-primary);">0원</span>
                            </div>
                        </div>
                        <div class="auth-form-group" style="margin-top:14px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:10px 12px; font-size:0.82rem; color:#334155;">
                            <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; margin:0; font-weight:600; line-height:1.45;">
                                <input type="checkbox" id="checkoutAgreePolicy" checked style="margin-top:3px; width:15px; height:15px; cursor:pointer; flex-shrink:0;">
                                <span>[필수] 주문 상품 정보, <a href="policies.html?tab=refund" target="_blank" style="color:#16a34a; text-decoration:underline;">취소·교환·환불정책</a> 및 <a href="policies.html?tab=privacy" target="_blank" style="color:#16a34a; text-decoration:underline;">개인정보처리방침</a>(결제·배송 제공)에 동의합니다.</span>
                            </label>
                        </div>
                        <button type="submit" class="auth-submit-btn" id="btnSubmitCheckout">결제 및 주문 완료하기</button>
                    </form>
                    <div id="checkoutMsg" class="auth-message"></div>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', checkoutHTML);

    const cartOverlay = document.getElementById('cartOverlay');
    const closeCartBtn = document.getElementById('closeCartBtn');
    const btnCartCheckout = document.getElementById('btnCartCheckout');
    const checkoutOverlay = document.getElementById('checkoutOverlay');
    const closeCheckoutBtn = document.getElementById('closeCheckoutBtn');
    const checkoutForm = document.getElementById('checkoutForm');
    const checkoutMsg = document.getElementById('checkoutMsg');
    const sameAsOrdererChk = document.getElementById('checkoutSameAsOrderer');
    const recipientFieldsBox = document.getElementById('checkoutRecipientFields');
    const recipientNameInput = document.getElementById('checkoutRecipientName');
    const recipientPhoneInput = document.getElementById('checkoutRecipientPhone');

    function resetRecipientFields() {
        if (sameAsOrdererChk) sameAsOrdererChk.checked = true;
        if (recipientFieldsBox) recipientFieldsBox.style.display = 'none';
        if (recipientNameInput) {
            recipientNameInput.value = '';
            recipientNameInput.required = false;
        }
        if (recipientPhoneInput) {
            recipientPhoneInput.value = '';
            recipientPhoneInput.required = false;
        }
    }
    window.resetCheckoutRecipientFields = resetRecipientFields;

    if (sameAsOrdererChk) {
        sameAsOrdererChk.addEventListener('change', () => {
            const isSame = sameAsOrdererChk.checked;
            if (recipientFieldsBox) recipientFieldsBox.style.display = isSame ? 'none' : 'block';
            if (recipientNameInput) {
                recipientNameInput.required = !isSame;
                if (isSame) recipientNameInput.value = '';
            }
            if (recipientPhoneInput) {
                recipientPhoneInput.required = !isSame;
                if (isSame) recipientPhoneInput.value = '';
            }
        });
    }

    // 결제 수단 선택 및 증빙 서류 UI 이벤트 바인딩
    const paymentMethodOptions = document.getElementById('paymentMethodOptions');
    const directBankInfo = document.getElementById('directBankInfo');
    const cardReceiptNotice = document.getElementById('checkoutCardReceiptNotice');
    const bankReceiptSection = document.getElementById('checkoutBankReceiptSection');
    const taxInvoiceFields = document.getElementById('checkoutTaxInvoiceFields');
    const cashReceiptFields = document.getElementById('checkoutCashReceiptFields');
    const receiptTypeRadios = document.querySelectorAll('input[name="checkoutReceiptType"]');

    function updateReceiptFieldsVisibility(selectedReceiptType) {
        if (taxInvoiceFields) taxInvoiceFields.style.display = selectedReceiptType === 'tax_invoice' ? 'block' : 'none';
        if (cashReceiptFields) cashReceiptFields.style.display = selectedReceiptType === 'cash_receipt' ? 'block' : 'none';

        if (selectedReceiptType === 'tax_invoice') {
            const compEl = document.getElementById('checkoutReceiptCompany');
            const emailEl = document.getElementById('checkoutReceiptEmail');
            const orgVal = document.getElementById('checkoutOrg')?.value.trim() || '';
            const emailVal = document.getElementById('checkoutEmail')?.value.trim() || '';
            if (compEl && !compEl.value && orgVal) compEl.value = orgVal;
            if (emailEl && !emailEl.value && emailVal) emailEl.value = emailVal;
        } else if (selectedReceiptType === 'cash_receipt') {
            const cashNumEl = document.getElementById('checkoutReceiptCashNum');
            const phoneVal = document.getElementById('checkoutPhone')?.value.trim() || '';
            if (cashNumEl && !cashNumEl.value && phoneVal) cashNumEl.value = phoneVal;
        }
    }

    function syncReceiptSectionByMethod(method) {
        const isBankLike = (method === 'BANK' || method === 'DIRECT_BANK');
        if (cardReceiptNotice) cardReceiptNotice.style.display = isBankLike ? 'none' : 'block';
        if (bankReceiptSection) bankReceiptSection.style.display = isBankLike ? 'block' : 'none';
        if (!isBankLike) {
            const noneRadio = document.querySelector('input[name="checkoutReceiptType"][value="none"]');
            if (noneRadio) noneRadio.checked = true;
            updateReceiptFieldsVisibility('none');
        }
    }

    function resetReceiptFields() {
        const noneRadio = document.querySelector('input[name="checkoutReceiptType"][value="none"]');
        if (noneRadio) noneRadio.checked = true;
        ['checkoutReceiptBizNum', 'checkoutReceiptCompany', 'checkoutReceiptCeo', 'checkoutReceiptEmail', 'checkoutReceiptCashNum'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        const usageEl = document.getElementById('checkoutReceiptCashUsage');
        if (usageEl) usageEl.value = '소득공제';
        updateReceiptFieldsVisibility('none');
        syncReceiptSectionByMethod('CARD');
    }
    window.resetCheckoutReceiptFields = resetReceiptFields;

    window.prefillCheckoutUserProfile = function(user, profile) {
        if (!profile) return;
        if (document.getElementById('checkoutName')) document.getElementById('checkoutName').value = profile.full_name || '';
        if (document.getElementById('checkoutPhone')) document.getElementById('checkoutPhone').value = profile.phone || '';
        if (document.getElementById('checkoutEmail')) document.getElementById('checkoutEmail').value = (user && user.email) || profile.email || '';
        if (document.getElementById('checkoutOrg')) document.getElementById('checkoutOrg').value = profile.organization || '';
        const rawAddress = profile.address || '';
        if (rawAddress.includes('||')) {
            const addrs = rawAddress.split('||');
            if (document.getElementById('checkoutAddress')) document.getElementById('checkoutAddress').value = addrs[0] || '';
            if (document.getElementById('checkoutAddressDetail')) document.getElementById('checkoutAddressDetail').value = addrs[1] || '';
        } else {
            if (document.getElementById('checkoutAddress')) document.getElementById('checkoutAddress').value = rawAddress;
            if (document.getElementById('checkoutAddressDetail')) document.getElementById('checkoutAddressDetail').value = '';
        }
        if (document.getElementById('checkoutReceiptBizNum') && profile.biz_number) {
            document.getElementById('checkoutReceiptBizNum').value = profile.biz_number;
        }
        if (document.getElementById('checkoutReceiptCompany') && profile.organization) {
            document.getElementById('checkoutReceiptCompany').value = profile.organization;
        }
        if (document.getElementById('checkoutReceiptEmail') && ((user && user.email) || profile.email)) {
            document.getElementById('checkoutReceiptEmail').value = (user && user.email) || profile.email;
        }
        if (document.getElementById('checkoutReceiptCashNum') && profile.phone) {
            document.getElementById('checkoutReceiptCashNum').value = profile.phone;
        }
    };

    receiptTypeRadios.forEach(r => {
        r.addEventListener('change', () => {
            if (r.checked) updateReceiptFieldsVisibility(r.value);
        });
    });

    function resetPaymentMethod() {
        if (paymentMethodOptions) {
            const options = paymentMethodOptions.querySelectorAll('.method-option');
            options.forEach(o => o.classList.remove('active'));
            const defaultOption = paymentMethodOptions.querySelector('.method-option[data-method="CARD"]');
            if (defaultOption) {
                defaultOption.classList.add('active');
                const radio = defaultOption.querySelector('input[type="radio"]');
                if (radio) radio.checked = true;
            }
        }
        if (directBankInfo) {
            directBankInfo.style.display = 'none';
        }
        syncReceiptSectionByMethod('CARD');
    }

    if (paymentMethodOptions) {
        const options = paymentMethodOptions.querySelectorAll('.method-option');
        options.forEach(opt => {
            opt.addEventListener('click', () => {
                options.forEach(o => o.classList.remove('active'));
                opt.classList.add('active');
                const radio = opt.querySelector('input[type="radio"]');
                if (radio) {
                    radio.checked = true;
                    if (radio.value === 'DIRECT_BANK') {
                        if (directBankInfo) directBankInfo.style.display = 'block';
                    } else {
                        if (directBankInfo) directBankInfo.style.display = 'none';
                    }
                    syncReceiptSectionByMethod(radio.value);
                }
            });
        });
    }

    // 결제 모달 열기 이벤트
    if (btnCartCheckout) {
        btnCartCheckout.addEventListener('click', async (e) => {
            e.preventDefault();
            
            // 일반 장바구니 결제이므로 바로구매 플래그 초기화
            sessionStorage.setItem('is_direct_buy', 'false');
            sessionStorage.removeItem('direct_buy_item');

            const cart = getCart();
            if (cart.length === 0) {
                alert('장바구니가 비어 있습니다.');
                return;
            }
            closeCart();
            
            // 토탈 가격 표시 및 주문 상품 요약 렌더링
            let total = 0;
            cart.forEach(item => total += item.price * item.qty);

            let summaryText = '';
            if (cart.length === 1) {
                summaryText = `${cart[0].name} (수량: ${cart[0].qty}개)`;
            } else {
                summaryText = `${cart[0].name} 외 ${cart.length - 1}건 (총 수량: ${cart.reduce((acc, x) => acc + x.qty, 0)}개)`;
            }
            const summaryEl = document.getElementById('checkoutProductSummary');
            if (summaryEl) summaryEl.innerText = summaryText;
            
            // 모달 초기화
            if (typeof window.resetCheckoutRecipientFields === 'function') window.resetCheckoutRecipientFields();
            if (typeof window.resetCheckoutReceiptFields === 'function') window.resetCheckoutReceiptFields();
            if (typeof resetPaymentMethod === 'function') resetPaymentMethod();
            if (document.getElementById('checkoutMemo')) document.getElementById('checkoutMemo').value = '';
            if (checkoutMsg) {
                checkoutMsg.className = 'auth-message';
                checkoutMsg.style.display = 'none';
                checkoutMsg.textContent = '';
            }

            // 포인트/쿠폰 할인 UI 초기화
            if (typeof window.initCheckoutDiscountUI === 'function') {
                window.initCheckoutDiscountUI(total);
            }

            // 모달 열기
            checkoutOverlay.style.display = 'flex';

            // 로그인 사용자 정보 자동 채우기
            if (window.supabase) {
                try {
                    const { data: { user } } = await window.supabase.auth.getUser();
                    if (user) {
                        const { data: profile } = await window.supabase.from('profiles').select('*').eq('id', user.id).single();
                        if (profile && typeof window.prefillCheckoutUserProfile === 'function') {
                            window.prefillCheckoutUserProfile(user, profile);
                        }
                    }
                } catch (err) {
                    console.error('Failed to pre-fill user info:', err);
                }
            }
        });
    }

    // 결제 모달 닫기
    if (closeCheckoutBtn) {
        closeCheckoutBtn.addEventListener('click', () => {
            checkoutOverlay.style.display = 'none';
        });
    }
    if (checkoutOverlay) {
        checkoutOverlay.addEventListener('click', (e) => {
            if (e.target === checkoutOverlay) {
                checkoutOverlay.style.display = 'none';
            }
        });
    }

    // 주문서 제출 이벤트 (NICEPAY 결제창 연동)
    if (checkoutForm) {
        checkoutForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const submitBtn = document.getElementById('btnSubmitCheckout');
            const originalBtnText = submitBtn.innerText;
            submitBtn.innerText = '결제 요청 중...';
            submitBtn.disabled = true;

            if (checkoutMsg) {
                checkoutMsg.className = 'auth-message';
                checkoutMsg.style.display = 'none';
            }

            try {
                const name = document.getElementById('checkoutName').value.trim();
                const phone = document.getElementById('checkoutPhone').value.trim();
                const email = document.getElementById('checkoutEmail').value.trim();
                const org = document.getElementById('checkoutOrg').value.trim();
                const addressBase = document.getElementById('checkoutAddress').value.trim();
                const addressDetail = document.getElementById('checkoutAddressDetail').value.trim();
                const address = addressDetail ? `${addressBase}||${addressDetail}` : addressBase;
                const fullAddressText = addressDetail ? `${addressBase} ${addressDetail}`.trim() : addressBase;
                const orderMemo = (document.getElementById('checkoutMemo')?.value || '').trim();
                const sameAsOrderer = document.getElementById('checkoutSameAsOrderer')?.checked !== false;
                const recipientName = sameAsOrderer ? name : (document.getElementById('checkoutRecipientName')?.value.trim() || '');
                const recipientPhone = sameAsOrderer ? phone : (document.getElementById('checkoutRecipientPhone')?.value.trim() || '');
                if (!sameAsOrderer && (!recipientName || !recipientPhone)) {
                    throw new Error('수령인 이름과 연락처를 모두 입력해 주세요.');
                }
                
                // 선택된 결제수단 가져오기 (디폴트는 CARD)
                const paymentMethodEl = document.querySelector('input[name="paymentMethod"]:checked');
                const paymentMethod = paymentMethodEl ? paymentMethodEl.value : 'CARD';

                // 지출증빙 (세금계산서 / 현금영수증) 정보 수집 및 검증
                let receiptType = 'none';
                let receiptBizNumber = '';
                let receiptCompanyName = '';
                let receiptCeoName = '';
                let receiptEmail = '';
                if (paymentMethod === 'BANK' || paymentMethod === 'DIRECT_BANK') {
                    const checkedRcpt = document.querySelector('input[name="checkoutReceiptType"]:checked');
                    receiptType = checkedRcpt ? checkedRcpt.value : 'none';
                    if (receiptType === 'tax_invoice') {
                        receiptBizNumber = (document.getElementById('checkoutReceiptBizNum')?.value || '').trim();
                        receiptCompanyName = (document.getElementById('checkoutReceiptCompany')?.value || '').trim();
                        receiptCeoName = (document.getElementById('checkoutReceiptCeo')?.value || '').trim();
                        receiptEmail = (document.getElementById('checkoutReceiptEmail')?.value || '').trim();
                        if (!receiptBizNumber || !receiptCompanyName || !receiptEmail) {
                            throw new Error('세금계산서 발행을 위해 사업자등록번호, 상호/기관명, 수신 이메일을 모두 입력해 주세요.');
                        }
                    } else if (receiptType === 'cash_receipt') {
                        const cashUsage = (document.getElementById('checkoutReceiptCashUsage')?.value || '소득공제').trim();
                        const cashNum = (document.getElementById('checkoutReceiptCashNum')?.value || '').trim();
                        if (!cashNum) {
                            throw new Error('현금영수증 발급 번호(휴대폰번호 또는 사업자번호)를 입력해 주세요.');
                        }
                        receiptBizNumber = `[${cashUsage}] ${cashNum}`;
                    }
                }

                const cart = getCheckoutItems();
                if (cart.length === 0) {
                    throw new Error('결제할 상품 정보가 없습니다.');
                }
                const checkoutAgree = document.getElementById('checkoutAgreePolicy');
                if (checkoutAgree && !checkoutAgree.checked) {
                    throw new Error('취소·환불정책 및 개인정보처리방침에 동의해 주세요.');
                }

                // 상품명 문자열 포맷팅
                let orderProductName = cart[0].name;
                if (cart.length > 1) {
                    orderProductName += ` 외 ${cart.length - 1}건`;
                }

                // 총 수량 및 최종 금액 계산 (포인트/쿠폰 차감 적용)
                let totalQuantity = 0;
                let rawTotalPrice = 0;
                cart.forEach(item => {
                    totalQuantity += item.qty;
                    rawTotalPrice += item.price * item.qty;
                });

                const MIN_BENEFIT_ORDER_AMOUNT = 30000;
                let usedPoints = 0;
                let couponDiscount = 0;
                let couponName = '';

                if (rawTotalPrice >= MIN_BENEFIT_ORDER_AMOUNT) {
                    usedPoints = parseInt(document.getElementById('checkoutPointInput')?.value || '0', 10) || 0;
                    const couponSel = document.getElementById('checkoutCouponSelect');
                    if (couponSel && couponSel.value) {
                        const opt = couponSel.options[couponSel.selectedIndex];
                        couponDiscount = parseInt(opt.dataset.discount || '0', 10) || 0;
                        couponName = (opt.textContent || '').trim();
                    }
                }

                if (!window.supabase) {
                    throw new Error('Supabase client가 초기화되지 않았습니다.');
                }

                // 포인트 사용 시 유효성 검증
                if (usedPoints > 0) {
                    const { data: { user } } = await window.supabase.auth.getUser();
                    if (!user) {
                        alert('포인트를 사용하려면 로그인이 필요합니다.');
                        submitBtn.innerText = originalBtnText;
                        submitBtn.disabled = false;
                        return;
                    }
                    const currPts = (typeof window.getUserPoints === 'function') 
                        ? await window.getUserPoints(user.id) 
                        : checkoutUserMaxPoints;
                    if (usedPoints > currPts) {
                        alert(`보유 포인트(${currPts.toLocaleString()} P)를 초과하여 사용할 수 없습니다.`);
                        if (document.getElementById('checkoutPointInput')) {
                            document.getElementById('checkoutPointInput').value = currPts;
                        }
                        recalcCheckoutTotals();
                        submitBtn.innerText = originalBtnText;
                        submitBtn.disabled = false;
                        return;
                    }
                }

                const totalPrice = Math.max(0, rawTotalPrice - usedPoints - couponDiscount);
                const finalReceiptType = (totalPrice > 0) ? receiptType : 'none';
                const finalReceiptStatus = (finalReceiptType !== 'none') ? 'pending' : 'none';

                // DB에 기록할 품목 JSON (단가 포함)
                const parsedItemsForDb = cart.map(x => ({ id: x.productId || null, name: x.name, qty: x.qty, price: x.price }));
                const itemsJson = JSON.stringify(parsedItemsForDb);

                const buildOrderCustomerName = (method, ptsDeducted, uid) => {
                    const safeName = (name || '').replace(/\|\|/g, ' ').trim();
                    const safeOrg = (org || '').replace(/\|\|/g, ' ').trim();
                    let meta = `${safeName}||${method}||${safeOrg}||${itemsJson}`;
                    if (address) meta += `||ADDR:${encodeURIComponent(address)}`;
                    if (email) meta += `||EMAIL:${encodeURIComponent(email)}`;
                    meta += `||RAW_TOTAL:${rawTotalPrice}`;
                    if (couponDiscount > 0) {
                        meta += `||COUPON_DISC:${couponDiscount}`;
                        if (couponName) meta += `||COUPON_NAME:${encodeURIComponent(couponName)}`;
                    }
                    if (!sameAsOrderer) {
                        meta += `||RECIP_NAME:${encodeURIComponent(recipientName)}`;
                        meta += `||RECIP_PHONE:${encodeURIComponent(recipientPhone)}`;
                    }
                    if (finalReceiptType !== 'none') {
                        meta += `||RCPT_TYPE:${finalReceiptType}`;
                        if (receiptBizNumber) meta += `||RCPT_NUM:${encodeURIComponent(receiptBizNumber)}`;
                        if (receiptCompanyName) meta += `||RCPT_COMP:${encodeURIComponent(receiptCompanyName)}`;
                        if (receiptCeoName) meta += `||RCPT_CEO:${encodeURIComponent(receiptCeoName)}`;
                        if (receiptEmail) meta += `||RCPT_EMAIL:${encodeURIComponent(receiptEmail)}`;
                        meta += `||RCPT_STATUS:${finalReceiptStatus}`;
                    }
                    if (orderMemo) meta += `||MEMO:${encodeURIComponent(orderMemo)}`;
                    if (usedPoints > 0) meta += `||USED_POINTS:${usedPoints}`;
                    if (uid) meta += `||USER_ID:${uid}`;
                    if (ptsDeducted) meta += '||PTS_DEDUCTED';
                    return meta;
                };

                const insertOrderWithSchemaFallback = async (method, ptsDeducted, uid, finalAmt, statusStr) => {
                    const legacyRow = {
                        customer_name: buildOrderCustomerName(method, ptsDeducted, uid),
                        customer_phone: phone,
                        product_name: orderProductName,
                        quantity: totalQuantity,
                        total_price: finalAmt,
                        status: statusStr
                    };
                    const normalizedRow = {
                        ...legacyRow,
                        user_id: uid || null,
                        customer_email: email || null,
                        organization: org || null,
                        recipient_name: recipientName || name,
                        recipient_phone: recipientPhone || phone,
                        address: fullAddressText || null,
                        payment_method: method,
                        items: parsedItemsForDb,
                        raw_total_price: rawTotalPrice,
                        used_points: usedPoints,
                        coupon_discount: couponDiscount,
                        coupon_name: couponName || null,
                        customer_memo: orderMemo || null,
                        receipt_type: finalReceiptType,
                        receipt_biz_number: finalReceiptType !== 'none' ? (receiptBizNumber || null) : null,
                        receipt_company_name: finalReceiptType === 'tax_invoice' ? (receiptCompanyName || null) : null,
                        receipt_ceo_name: finalReceiptType === 'tax_invoice' ? (receiptCeoName || null) : null,
                        receipt_email: finalReceiptType === 'tax_invoice' ? (receiptEmail || null) : null,
                        receipt_status: finalReceiptStatus
                    };
                    let res = await window.supabase.from('orders').insert([normalizedRow]).select();
                    if (res.error) {
                        const code = String(res.error.code || '');
                        const msg = String(res.error.message || '').toLowerCase();
                        if (code === 'PGRST204' || code === '42703' || msg.includes('schema cache') || msg.includes('does not exist')) {
                            res = await window.supabase.from('orders').insert([legacyRow]).select();
                        }
                    }
                    return res;
                };

                // 0. 전액 포인트/할인 결제 분기 (PG/무통장 불필요)
                if (totalPrice === 0) {
                    const { data: { user } } = await window.supabase.auth.getUser();
                    const uid = user ? user.id : '';

                    const { data: orderData, error: orderError } = await insertOrderWithSchemaFallback('POINT', usedPoints > 0, uid, 0, '준비중');

                    if (orderError) throw orderError;
                    if (!orderData || orderData.length === 0) {
                        throw new Error('주문 생성에 실패했습니다.');
                    }

                    const orderId = orderData[0].id;

                    if (user) {
                        try {
                            await window.supabase.from('profiles').update({
                                phone: phone,
                                organization: org,
                                address: address
                            }).eq('id', user.id);
                        } catch (pErr) {}

                        if (usedPoints > 0) {
                            const currPts = (typeof window.getUserPoints === 'function') ? await window.getUserPoints(user.id) : checkoutUserMaxPoints;
                            const newPts = Math.max(0, currPts - usedPoints);
                            if (typeof window.setUserPoints === 'function') {
                                await window.setUserPoints(user.id, newPts);
                            }

                            try {
                                const { data: logCfg } = await window.supabase.from('site_configs').select('value').eq('key', 'point_logs').single();
                                const logs = logCfg && Array.isArray(logCfg.value) ? logCfg.value : [];
                                logs.unshift({
                                    id: 'LOG_' + Date.now(),
                                    timestamp: new Date().toLocaleString('ko-KR'),
                                    type: '결제 사용 (-)',
                                    target: `${name} (${user.email || phone})`,
                                    details: `-${usedPoints.toLocaleString()} P (최종 보유: ${newPts.toLocaleString()} P)`,
                                    reason: `전액 포인트 결제 사용 (주문번호: #${orderId})`,
                                    manager: '시스템'
                                });
                                await window.supabase.from('site_configs').upsert({ key: 'point_logs', value: logs });
                            } catch (le) {}
                        }
                    }

                    const isDirect = sessionStorage.getItem('is_direct_buy') === 'true';
                    if (!isDirect) {
                        localStorage.removeItem('sg_limu_cart');
                    }
                    sessionStorage.removeItem('is_direct_buy');
                    sessionStorage.removeItem('direct_buy_item');
                    localStorage.removeItem('sg_limu_pending_order');
                    renderCart();

                    checkoutOverlay.style.display = 'none';
                    alert(`포인트(할인)로 전액 결제되었습니다!\n주문이 정상적으로 접수되었습니다.\n\n주문번호: #${orderId}`);
                    submitBtn.innerText = originalBtnText;
                    submitBtn.disabled = false;
                    location.reload();
                    return;
                }

                // 1. 무통장 직접 송금 분기 처리
                if (paymentMethod === 'DIRECT_BANK') {
                    const { data: { user } } = await window.supabase.auth.getUser();
                    const uid = user ? user.id : '';

                    // 무통장입금 주문 등록 (상태: pending - 결제대기)
                    const { data: orderData, error: orderError } = await insertOrderWithSchemaFallback(paymentMethod, usedPoints > 0, uid, totalPrice, 'pending');

                    if (orderError) throw orderError;
                    if (!orderData || orderData.length === 0) {
                        throw new Error('주문 생성에 실패했습니다.');
                    }

                    const orderId = orderData[0].id;

                    // 로그인 회원인 경우 프로필의 주소/연락처 및 차감된 포인트 자동 갱신
                    if (user) {
                        try {
                            await window.supabase.from('profiles').update({
                                phone: phone,
                                organization: org,
                                address: address
                            }).eq('id', user.id);
                        } catch (pErr) {}

                        if (usedPoints > 0) {
                            const currPts = (typeof window.getUserPoints === 'function') ? await window.getUserPoints(user.id) : 5000;
                            const newPts = Math.max(0, currPts - usedPoints);
                            if (typeof window.setUserPoints === 'function') {
                                await window.setUserPoints(user.id, newPts);
                            }

                            try {
                                const { data: logCfg } = await window.supabase.from('site_configs').select('value').eq('key', 'point_logs').single();
                                const logs = logCfg && Array.isArray(logCfg.value) ? logCfg.value : [];
                                logs.unshift({
                                    id: 'LOG_' + Date.now(),
                                    timestamp: new Date().toLocaleString('ko-KR'),
                                    type: '결제 사용 (-)',
                                    target: `${name} (${user.email || phone})`,
                                    details: `-${usedPoints.toLocaleString()} P (최종 보유: ${newPts.toLocaleString()} P)`,
                                    reason: `무통장 주문 포인트 사용 (주문번호: #${orderId})`,
                                    manager: '시스템'
                                });
                                await window.supabase.from('site_configs').upsert({ key: 'point_logs', value: logs });
                            } catch (le) {}
                        }
                    }

                    // 카트 비우기 및 UI 정리
                    const isDirect = sessionStorage.getItem('is_direct_buy') === 'true';
                    if (!isDirect) {
                        localStorage.removeItem('sg_limu_cart');
                    }
                    sessionStorage.removeItem('is_direct_buy');
                    sessionStorage.removeItem('direct_buy_item');
                    localStorage.removeItem('sg_limu_pending_order');
                    renderCart();

                    checkoutOverlay.style.display = 'none';

                    alert(`주문이 성공적으로 완료되었습니다!\n\n[무통장 입금 계좌 안내]\n은행: 기업은행\n계좌번호: 096-058709-04-010\n예금주: 주식회사에스지라이뮤\n입금금액: ${totalPrice.toLocaleString()}원\n\n주문자명(${name})으로 입금해 주셔야 확인이 가능합니다.`);
                    
                    submitBtn.innerText = originalBtnText;
                    submitBtn.disabled = false;
                    location.reload();
                    return;
                }

                // 2. PG 결제창(신용카드/실시간 계좌이체) 분기 처리
                // NICEPAY SDK 로드 여부 검증
                if (!window.goPay) {
                    throw new Error('나이스페이 결제 모듈이 아직 로드되지 않았습니다. 잠시 후 다시 시도해 주세요.');
                }

                const { data: { user } } = await window.supabase.auth.getUser();
                const uid = user ? user.id : '';

                // Supabase orders 테이블에 주문 추가 (상태: pending)
                const { data: orderData, error: orderError } = await insertOrderWithSchemaFallback(paymentMethod, false, uid, totalPrice, 'pending');

                if (orderError) throw orderError;
                if (!orderData || orderData.length === 0) {
                    throw new Error('주문 생성에 실패했습니다.');
                }

                const orderId = orderData[0].id; // 생성된 주문 ID (Moid로 사용)

                // 로그인 회원인 경우 프로필의 주소/연락처 자가 치유(자동 저장)
                if (user) {
                    await window.supabase.from('profiles').update({
                        phone: phone,
                        organization: org,
                        address: address
                    }).eq('id', user.id);
                }

                // 3. NICEPAY 서명 데이터 생성 (SHA-256)
                const NICEPAY_MID = 'SG1142086m';
                const NICEPAY_KEY = 'AaJF/v+0i2QFScNpEl2pNs/5VqTk6rRyh2iwP1RlQ7Oxhta5jNNAitKJpY0Q15Lcm4p8jOD0UZ40ob9XgkJyoA==';
                
                // Return URL: Vercel 서버리스 콜백(/api/nicepay-callback) 우선 지정 (로컬/비HTTPS 환경만 Supabase Edge Function 폴백)
                const redirectTarget = window.location.origin + window.location.pathname + window.location.search;
                let NICEPAY_RETURN_URL = `${window.location.origin}/api/nicepay-callback?redirect_url=${encodeURIComponent(redirectTarget)}`;
                if (window.location.protocol !== 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
                    NICEPAY_RETURN_URL = 'https://xxvfgnoffomrhtxitqkj.supabase.co/functions/v1/nicepay-callback?redirect_url=' + encodeURIComponent(redirectTarget);
                }

                const ediDate = getEdiDate();
                
                // SignData = SHA256(EdiDate + MID + Amt + MerchantKey)
                const signSource = ediDate + NICEPAY_MID + totalPrice + NICEPAY_KEY;
                const signData = await sha256(signSource);

                // 4. NICEPAY 결제를 위한 히든 폼 생성 및 전송
                // 기존 결제 폼 제거
                const existingForm = document.querySelector('form[name="payForm"]');
                if (existingForm) {
                    existingForm.remove();
                }

                const form = document.createElement('form');
                form.name = 'payForm';
                form.method = 'POST';
                form.action = NICEPAY_RETURN_URL; // NICEPAY가 최종 결제 완료 후 POST 결과를 전송할 주소

                // 필드값 정의
                const fields = {
                    PayMethod: paymentMethod, // CARD 또는 BANK
                    GoodsName: orderProductName,
                    Amt: totalPrice,
                    MID: NICEPAY_MID,
                    Moid: orderId,
                    BuyerName: name,
                    BuyerTel: phone,
                    BuyerEmail: email,
                    EdiDate: ediDate,
                    SignData: signData,
                    CharSet: 'utf-8',
                    GoodsCl: '1', // 1: 실물, 0: 컨텐츠
                    TransType: '0', // 0: 일반, 1: 에스크로
                    NP_Keytype: '2' // 2: SHA256
                };

                for (const [key, value] of Object.entries(fields)) {
                    const input = document.createElement('input');
                    input.type = 'hidden';
                    input.name = key;
                    input.value = value;
                    form.appendChild(input);
                }

                document.body.appendChild(form);

                // 결제 완료 시 로컬 카트 및 사용 포인트 정리를 위한 임시 세션 마킹
                localStorage.setItem('sg_limu_pending_order', orderId);
                localStorage.setItem('sg_limu_pending_used_points', usedPoints.toString());
                localStorage.setItem('sg_limu_pending_user_id', uid);

                // 5. NICEPAY 결제창 시작
                goPay(form);
                
                // 버튼 상태 복구
                submitBtn.innerText = originalBtnText;
                submitBtn.disabled = false;

            } catch (err) {
                console.error('Order checkout error:', err);
                if (checkoutMsg) {
                    checkoutMsg.textContent = '결제 요청 실패: ' + (err.message || '알 수 없는 오류');
                    checkoutMsg.classList.add('error');
                    checkoutMsg.style.display = 'block';
                }
                submitBtn.innerText = originalBtnText;
                submitBtn.disabled = false;
            }
        });
    }
    
    // 2. 상단 메뉴 바 장바구니 아이콘 찾아서 뱃지 달기 및 클릭이벤트 연동
    const topCartIcons = document.querySelectorAll('.header-utils .fa-cart-shopping');
    topCartIcons.forEach(icon => {
        const parentLink = icon.closest('a');
        if(parentLink) {
            parentLink.style.position = 'relative';
            parentLink.insertAdjacentHTML('beforeend', '<span class="cart-badge" id="topCartBadge">0</span>');
            
            parentLink.addEventListener('click', (e) => {
                e.preventDefault();
                openCart();
            });
        }
    });

    // 사이드바 장바구니 버튼 연동
    const asideCartBtns = document.querySelectorAll('.cart-btn-aside');
    asideCartBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            
            // 다른 팝업(관심상품, 최근본상품 등) 닫기
            const wishlistWindow = document.getElementById('wishlistWindow');
            if (wishlistWindow) wishlistWindow.classList.remove('active');
            const recentWindow = document.getElementById('recentWindow');
            if (recentWindow) recentWindow.classList.remove('active');
            
            openCart();
        });
    });

    closeCartBtn.addEventListener('click', closeCart);
    cartOverlay.addEventListener('click', (e) => {
        if(e.target === cartOverlay) closeCart();
    });

    // 견적서 발행 버튼 연동
    const btnCartQuote = document.getElementById('btnCartQuote');
    if(btnCartQuote) {
        btnCartQuote.addEventListener('click', generateQuotePDF);
    }

    // 화면의 모든 장바구니 담기(.btn-cart) 버튼 연동
    const addCartBtns = document.querySelectorAll('.btn-cart');
    addCartBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            if (typeof window.handleAddToCart === 'function') {
                window.handleAddToCart();
                return;
            }
            // 상품 상세 페이지일 경우 정보 자동수집
            const TitleEl = document.querySelector('.product-title');
            const PriceEl = document.querySelector('.product-price');
            
            let pName = TitleEl ? TitleEl.innerText.trim() : document.title;
            if (!TitleEl && pName.includes(' - 에스지라이뮤')) {
                pName = pName.replace(' - 에스지라이뮤', '');
            }
            
            // 기본 가격 가져오기 (상세페이지면 window.basePrice를 우선 사용)
            let pPrice = window.basePrice;
            if (pPrice === undefined || pPrice === null) {
                const pPriceRaw = PriceEl ? PriceEl.innerText.replace(/[^0-9]/g, '') : "0";
                pPrice = parseInt(pPriceRaw) || 0;
            }
            
            // 상세페이지의 색상/사이즈 옵션 수집
            const colorSelect = document.getElementById('colorOption');
            const sizeSelect = document.getElementById('sizeOption');
            const qtyInput = document.getElementById('qtyInput');
            
            let selectedOptions = [];
            let optPrice = 0;
            let optionKeyParts = [];
            
            if (colorSelect && colorSelect.value && colorSelect.value !== '0|') {
                const val = colorSelect.value;
                const parts = val.split('|');
                if (parts.length === 2 && parts[1]) {
                    optPrice += parseInt(parts[0]) || 0;
                    selectedOptions.push(`색상: ${parts[1]}`);
                    optionKeyParts.push(parts[1]);
                }
            }
            if (sizeSelect && sizeSelect.value && sizeSelect.value !== '0|') {
                const val = sizeSelect.value;
                const parts = val.split('|');
                if (parts.length === 2 && parts[1]) {
                    optPrice += parseInt(parts[0]) || 0;
                    selectedOptions.push(`사이즈: ${parts[1]}`);
                    optionKeyParts.push(parts[1]);
                }
            }
            
            const finalUnitPrice = pPrice + optPrice;
            const qty = qtyInput ? (parseInt(qtyInput.value) || 1) : 1;
            
            // 장바구니에 담을 때 옵션 정보를 이름에 병기
            let displayName = pName;
            if (selectedOptions.length > 0) {
                displayName += ` (${selectedOptions.join(', ')})`;
            }
            
            // URL 파라미터에서 진짜 productId 추출
            const urlParams = new URLSearchParams(window.location.search);
            const productIdVal = urlParams.get('id') || '';
            
            const item = {
                id: pName + '_' + optionKeyParts.join('_') + '_' + finalUnitPrice + '_' + new Date().getTime(),
                productId: productIdVal,
                name: displayName,
                price: finalUnitPrice,
                qty: qty
            };
            
            addToCart(item);
            openCart();
        });
    });

    // 처음 접속시 랜더링
    renderCart();
});

// 핵심 로직 함수들
function getCart() {
    return JSON.parse(localStorage.getItem('sg_limu_cart')) || [];
}

function saveCart(cart) {
    localStorage.setItem('sg_limu_cart', JSON.stringify(cart));
}

function addToCart(newItem) {
    let cart = getCart();
    // 중복 상품이 있다면 수량 합산
    let existingItem = cart.find(item => item.name === newItem.name && item.price === newItem.price);
    
    if(existingItem) {
        existingItem.qty += (newItem.qty || 1);
    } else {
        cart.push(newItem);
    }
    
    saveCart(cart);
    renderCart(); // 추가 후 재렌더링
}

window.removeFromCart = function(id) {
    let cart = getCart();
    cart = cart.filter(item => item.id !== id);
    saveCart(cart);
    renderCart();
};

function renderCart() {
    let cart = getCart();
    const cartItemList = document.getElementById('cartItemList');
    const badge = document.getElementById('topCartBadge');
    
    if(!cartItemList) return;

    const btnCheckout = document.getElementById('btnCartCheckout');
    const btnQuote = document.getElementById('btnCartQuote');

    if(cart.length === 0) {
        cartItemList.innerHTML = `<div class="cart-empty"><i class="fa-solid fa-box-open" style="font-size:3rem; margin-bottom:15px;"></i><p>장바구니가 비어 있습니다.</p></div>`;
        document.getElementById('cartTotalPrice').innerText = '0원';
        if(badge) badge.style.display = 'none';
        
        // 장바구니가 비어있을 때 버튼 비활성화 및 스타일 적용
        if (btnCheckout) {
            btnCheckout.disabled = true;
            btnCheckout.style.opacity = '0.5';
            btnCheckout.style.cursor = 'not-allowed';
        }
        if (btnQuote) {
            btnQuote.disabled = true;
            btnQuote.style.opacity = '0.5';
            btnQuote.style.cursor = 'not-allowed';
        }
        return;
    }

    // 장바구니에 상품이 있을 때 버튼 활성화 및 스타일 복구
    if (btnCheckout) {
        btnCheckout.disabled = false;
        btnCheckout.style.opacity = '1';
        btnCheckout.style.cursor = 'pointer';
    }
    if (btnQuote) {
        btnQuote.disabled = false;
        btnQuote.style.opacity = '1';
        btnQuote.style.cursor = 'pointer';
    }

    // 뱃지 업데이트
    if(badge) {
        badge.innerText = cart.length;
        badge.style.display = 'inline-block';
    }

    let html = '';
    let total = 0;
    
    cart.forEach(item => {
        const itemTotal = item.price * item.qty;
        total += itemTotal;
        html += `
            <div class="cart-item">
                <div class="cart-item-info">
                    <h4>${item.name}</h4>
                    <p>${item.price.toLocaleString()}원 x ${item.qty}개</p>
                </div>
                <button class="cart-item-remove" onclick="removeFromCart('${item.id}')"><i class="fa-solid fa-xmark"></i></button>
            </div>
        `;
    });

    cartItemList.innerHTML = html;
    document.getElementById('cartTotalPrice').innerText = total.toLocaleString() + '원';
}

function openCart() {
    document.getElementById('cartOverlay').classList.add('open');
}

function closeCart() {
    document.getElementById('cartOverlay').classList.remove('open');
}

// ==========================================
// 견적서 PDF 자동 발행 기능
// ==========================================
async function generateQuotePDF() {
    const cart = getCart();
    if(cart.length === 0) {
        alert('장바구니에 상품을 담아주세요.');
        return;
    }

    const btn = document.getElementById('btnCartQuote');
    const originalText = btn.innerText;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 생성 중...';
    btn.disabled = true;

    try {
        // 1. 사용자 정보 가져오기 (Supabase 연동 시도)
        let purchaserInfo = { name: "귀하", org: "기관/개인", phone: "-" };
        
        // auth.js의 supabase 클라이언트를 전역에서 접근 가능한지 확인 (또는 직접 초기화)
        if (window.supabase) {
            const { data: { user } } = await window.supabase.auth.getUser();
            if (user) {
                const { data: profile } = await window.supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .single();
                
                if (profile) {
                    purchaserInfo = {
                        name: profile.full_name || user.email.split('@')[0],
                        org: profile.organization || "개인",
                        phone: profile.phone || "-"
                    };
                }
            }
        }

        // 2. 날짜 계산
        const today = new Date();
        const dateStr = `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`;
        const validDate = new Date();
        validDate.setDate(today.getDate() + 30);
        const validStr = `${validDate.getFullYear()}년 ${validDate.getMonth() + 1}월 ${validDate.getDate()}일까지 (30일)`;

        // 3. 견적서 번호 
        const quoteNo = 'QL-' + today.getTime().toString().slice(-8);

        // 4. 제품 리스트 HTML 생성
        let total = 0;
        const itemRows = cart.map((item, idx) => {
            const sum = item.price * item.qty;
            total += sum;
            return `
                <tr>
                    <td style="text-align:center;">${idx + 1}</td>
                    <td style="padding:10px;">${item.name}</td>
                    <td style="text-align:center;">규격참조</td>
                    <td style="text-align:center; padding:10px;">${item.qty.toLocaleString()}</td>
                    <td style="text-align:right; padding:10px;">${item.price.toLocaleString()}</td>
                    <td style="text-align:right; padding:10px;">${sum.toLocaleString()}</td>
                    <td style="text-align:center;">-</td>
                </tr>
            `;
        }).join('');

        // 5. PDF 템플릿 생성
        const element = document.createElement('div');
        element.style.padding = '40px';
        element.style.fontFamily = "'Pretendard', sans-serif";
        element.style.color = '#333';
        element.style.background = '#fff';
        element.style.fontSize = '12px';

        element.innerHTML = `
            <div style="text-align:center; margin-bottom:20px;">
                <h1 style="font-size:32px; font-weight:800; border-bottom:4px double #000; display:inline-block; padding:0 30px 5px; margin-bottom:10px;">견 &nbsp; 적 &nbsp; 서</h1>
            </div>

            <div style="display:flex; justify-content:space-between; margin-bottom:20px;">
                <div style="flex:1; padding-right:20px;">
                    <p style="margin-bottom:8px;">문서번호 : ${quoteNo}</p>
                    <p style="margin-bottom:8px;">발행일자 : ${dateStr}</p>
                    <div style="border:2px solid #000; padding:15px; margin-top:10px; min-height:80px;">
                        <h2 style="font-size:18px; margin-bottom:10px;">${purchaserInfo.org} &nbsp; ${purchaserInfo.name} 貴下</h2>
                        <p style="font-size:13px; line-height:1.5;">아래와 같이 견적합니다.</p>
                        <p style="font-size:13px; font-weight:700; margin-top:10px; border-bottom:1px solid #333; display:inline-block;">합계금액 : ￦ ${total.toLocaleString()} (VAT포함)</p>
                    </div>
                </div>

                <div style="flex:1; display:flex;">
                    <table style="width:100%; border-collapse:collapse; border:2px solid #000; font-size:11px;">
                        <tr>
                            <td rowspan="5" style="width:25px; border-right:1px solid #000; text-align:center; background:#f9f9f9; font-weight:700;">공<br><br>급<br><br>자</td>
                            <td style="padding:5px; border-bottom:1px solid #000; border-right:1px solid #000; text-align:center; background:#f9f9f9;">사업자번호</td>
                            <td colspan="3" style="padding:5px; border-bottom:1px solid #000;">621-81-42086</td>
                        </tr>
                        <tr>
                            <td style="padding:5px; border-bottom:1px solid #000; border-right:1px solid #000; text-align:center; background:#f9f9f9;">상 호</td>
                            <td style="padding:5px; border-bottom:1px solid #000; border-right:1px solid #000;">(주)에스지라이뮤</td>
                            <td style="padding:5px; border-bottom:1px solid #000; border-right:1px solid #000; text-align:center; background:#f9f9f9;">성 명</td>
                            <td style="padding:5px; border-bottom:1px solid #000; position:relative;">
                                강인숙
                                <div style="position:absolute; right:5px; top:-5px;">
                                    <svg width="45" height="45" viewBox="0 0 100 100">
                                        <circle cx="50" cy="50" r="45" fill="none" stroke="red" stroke-width="3" opacity="0.8"/>
                                        <text x="50" y="45" text-anchor="middle" fill="red" font-size="16" font-weight="bold" opacity="0.8">에스지</text>
                                        <text x="50" y="65" text-anchor="middle" fill="red" font-size="16" font-weight="bold" opacity="0.8">라이뮤</text>
                                        <rect x="15" y="15" width="70" height="70" fill="none" stroke="red" stroke-width="2" transform="rotate(45 50 50)" opacity="0.3"/>
                                    </svg>
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:5px; border-bottom:1px solid #000; border-right:1px solid #000; text-align:center; background:#f9f9f9;">주 소</td>
                            <td colspan="3" style="padding:5px; border-bottom:1px solid #000;">부산광역시 금정구 놀이마당로 29-1 (청룡동)</td>
                        </tr>
                        <tr>
                            <td style="padding:5px; border-bottom:1px solid #000; border-right:1px solid #000; text-align:center; background:#f9f9f9;">업 태</td>
                            <td style="padding:5px; border-bottom:1px solid #000; border-right:1px solid #000;">도소매, 제조, 서비스</td>
                            <td style="padding:5px; border-bottom:1px solid #000; border-right:1px solid #000; text-align:center; background:#f9f9f9;">종 목</td>
                            <td style="padding:5px; border-bottom:1px solid #000;">도서관용품, 가구</td>
                        </tr>
                        <tr>
                            <td style="padding:5px; border-right:1px solid #000; text-align:center; background:#f9f9f9;">전화번호</td>
                            <td colspan="3" style="padding:5px;">Tel: 1544-5703 / Fax: 051-518-5985</td>
                        </tr>
                    </table>
                </div>
            </div>

            <table style="width:100%; border-collapse:collapse; border:2px solid #000; margin-bottom:20px;">
                <thead>
                    <tr style="background:#f2f2f2; font-weight:700;">
                        <td style="border:1px solid #000; padding:10px; text-align:center; width:30px;">NO</td>
                        <td style="border:1px solid #000; padding:10px; text-align:center;">품명 및 규격</td>
                        <td style="border:1px solid #000; padding:10px; text-align:center; width:60px;">단위</td>
                        <td style="border:1px solid #000; padding:10px; text-align:center; width:50px;">수량</td>
                        <td style="border:1px solid #000; padding:10px; text-align:center; width:100px;">단가</td>
                        <td style="border:1px solid #000; padding:10px; text-align:center; width:100px;">합계금액</td>
                        <td style="border:1px solid #000; padding:10px; text-align:center; width:60px;">비고</td>
                    </tr>
                </thead>
                <tbody style="min-height:300px;">
                    ${itemRows}
                    <!-- 빈 행 추가 (레이아웃 조절용) -->
                    ${Array(Math.max(0, 10 - cart.length)).fill(0).map(() => `<tr><td style="border:1px solid #000; height:30px;"></td><td style="border:1px solid #000;"></td><td style="border:1px solid #000;"></td><td style="border:1px solid #000;"></td><td style="border:1px solid #000;"></td><td style="border:1px solid #000;"></td><td style="border:1px solid #000;"></td></tr>`).join('')}
                </tbody>
                <tfoot>
                    <tr style="background:#f9f9f9; font-weight:700;">
                        <td colspan="2" style="border:1px solid #000; padding:12px; text-align:center; font-size:14px;">합 계 (TOTAL)</td>
                        <td colspan="5" style="border:1px solid #000; padding:12px; text-align:right; font-size:16px;">￦ ${total.toLocaleString()}</td>
                    </tr>
                </tfoot>
            </table>

            <div style="margin-top:20px; border:1px solid #ddd; padding:15px; border-radius:5px; line-height:1.6; font-size:11px; color:#666;">
                <p>● <strong>유효기간</strong>: ${validStr}</p>
                <p>● <strong>기타문의</strong>: 고객센터 1544-5703으로 연락주시기 바랍니다.</p>
                <p>● <strong>결제계좌</strong>: (예금주:주식회사에스지라이뮤) 기업은행 096-058709-04-010</p>
            </div>
        `;

        // 6. PDF 변환 및 다운로드
        const opt = {
            margin:       10,
            filename:     `견적서_${purchaserInfo.name}_${today.getTime()}.pdf`,
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  { scale: 2 },
            jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        if (window.html2pdf) {
            await html2pdf().set(opt).from(element).save();
        } else {
            console.error('html2pdf 라이브러리를 찾을 수 없습니다.');
            alert('PDF 생성 도구를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
        }

    } catch (err) {
        console.error('PDF 생성 중 오류:', err);
        alert('견적서 생성 중 오류가 발생했습니다.');
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

// [신규] 바로구매 주문서 모달 오픈용 전역 함수 (단일 또는 다중 옵션 품목 지원)
window.openCheckoutModal = function(items) {
    const itemList = Array.isArray(items) ? items : [items];
    sessionStorage.setItem('is_direct_buy', 'true');
    sessionStorage.setItem('direct_buy_item', JSON.stringify(itemList));

    const checkoutOverlay = document.getElementById('checkoutOverlay');
    const checkoutMsg = document.getElementById('checkoutMsg');
    
    let total = 0;
    itemList.forEach(item => total += item.price * item.qty);

    let summaryText = '';
    if (itemList.length === 1) {
        summaryText = `${itemList[0].name} (수량: ${itemList[0].qty}개)`;
    } else {
        summaryText = `${itemList[0].name} 외 ${itemList.length - 1}건 (총 수량: ${itemList.reduce((acc, x) => acc + x.qty, 0)}개)`;
    }
    const summaryEl = document.getElementById('checkoutProductSummary');
    if (summaryEl) summaryEl.innerText = summaryText;

    if (typeof window.resetCheckoutRecipientFields === 'function') window.resetCheckoutRecipientFields();
    if (typeof window.resetCheckoutReceiptFields === 'function') window.resetCheckoutReceiptFields();
    if (typeof resetPaymentMethod === 'function') resetPaymentMethod();
    if (document.getElementById('checkoutMemo')) document.getElementById('checkoutMemo').value = '';
    if (checkoutMsg) {
        checkoutMsg.className = 'auth-message';
        checkoutMsg.style.display = 'none';
        checkoutMsg.textContent = '';
    }

    if (typeof window.initCheckoutDiscountUI === 'function') {
        window.initCheckoutDiscountUI(total);
    }

    if (checkoutOverlay) checkoutOverlay.style.display = 'flex';

    if (window.supabase) {
        window.supabase.auth.getUser().then(({ data: { user } }) => {
            if (user) {
                window.supabase.from('profiles').select('*').eq('id', user.id).single().then(({ data: profile }) => {
                    if (profile && typeof window.prefillCheckoutUserProfile === 'function') {
                        window.prefillCheckoutUserProfile(user, profile);
                    }
                });
            }
        }).catch(err => console.error('Failed to pre-fill user info:', err));
    }
};

// [신규] 상세페이지 바로구매(결제창 즉시 이동) 처리용 전역 함수
window.buyNowDirect = async function(item) {
    // 바로구매 플래그 및 임시 결제 상품 세팅
    sessionStorage.setItem('is_direct_buy', 'true');
    
    // item.id가 원래 productId이므로 이를 productIdVal로 지정하고, id는 고유 식별자로 생성
    const productIdVal = item.productId || item.id;
    const finalName = item.name + (item.optionColor || item.optionSize ? ` (${[item.optionColor, item.optionSize].filter(Boolean).join(', ')})` : '');
    
    const cartItem = {
        id: productIdVal + '_' + (item.optionColor || '') + '_' + (item.optionSize || '') + '_' + new Date().getTime(),
        productId: productIdVal,
        name: finalName,
        price: item.price,
        qty: item.qty
    };
    
    sessionStorage.setItem('direct_buy_item', JSON.stringify(cartItem));

    const checkoutOverlay = document.getElementById('checkoutOverlay');
    const checkoutMsg = document.getElementById('checkoutMsg');
    
    // 장바구니 총합 대신 바로구매하려는 단일 품목 가격 * 수량만 적용
    let total = cartItem.price * cartItem.qty;

    // 주문 상품 요약 렌더링
    let summaryText = `${cartItem.name} (수량: ${cartItem.qty}개)`;
    const summaryEl = document.getElementById('checkoutProductSummary');
    if (summaryEl) summaryEl.innerText = summaryText;
    
    if (typeof window.resetCheckoutRecipientFields === 'function') window.resetCheckoutRecipientFields();
    if (typeof window.resetCheckoutReceiptFields === 'function') window.resetCheckoutReceiptFields();
    if (typeof resetPaymentMethod === 'function') resetPaymentMethod();
    if (document.getElementById('checkoutMemo')) document.getElementById('checkoutMemo').value = '';
    if (checkoutMsg) {
        checkoutMsg.className = 'auth-message';
        checkoutMsg.style.display = 'none';
        checkoutMsg.textContent = '';
    }

    if (typeof window.initCheckoutDiscountUI === 'function') {
        window.initCheckoutDiscountUI(total);
    }

    checkoutOverlay.style.display = 'flex';
    
    if (window.supabase) {
        try {
            const { data: { user } } = await window.supabase.auth.getUser();
            if (user) {
                const { data: profile } = await window.supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .single();
                
                if (profile && typeof window.prefillCheckoutUserProfile === 'function') {
                    window.prefillCheckoutUserProfile(user, profile);
                }
            }
        } catch (err) {
            console.error('Failed to pre-fill user info:', err);
        }
    }
};

// NICEPAY 결제 인증 완료 후 호출되는 콜백 함수
window.nicepaySubmit = function() {
    const form = document.querySelector('form[name="payForm"]');
    if (form) {
        form.submit();
    } else {
        console.error('NICEPAY 결제 폼(payForm)을 찾을 수 없습니다.');
    }
};

// Daum 우편번호 SDK 동적 로더 및 실행 헬퍼
if (typeof window.loadPostcodeSDK !== 'function') {
    window.loadPostcodeSDK = function(callback) {
        if (window.daum && window.daum.Postcode) {
            if (callback) callback();
            return;
        }
        const script = document.createElement('script');
        script.src = 'https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
        script.onload = () => {
            if (callback) callback();
        };
        document.head.appendChild(script);
    }
}

if (typeof window.openDaumPostcode !== 'function') {
    window.openDaumPostcode = function(addressInputId, detailInputId) {
        window.loadPostcodeSDK(() => {
            new daum.Postcode({
                oncomplete: function(data) {
                    let addr = '';
                    if (data.userSelectedType === 'R') {
                        addr = data.roadAddress;
                    } else {
                        addr = data.jibunAddress;
                    }
                    const addrInput = document.getElementById(addressInputId);
                    if (addrInput) {
                        addrInput.value = addr;
                    }
                    const detailInput = document.getElementById(detailInputId);
                    if (detailInput) {
                        detailInput.value = '';
                        detailInput.focus();
                    }
                }
            }).open();
        });
    }
}

// 주문서 작성 페이지 주소검색 리스너 바인딩
document.addEventListener('DOMContentLoaded', () => {
    const checkInterval = setInterval(() => {
        const btnSearch = document.getElementById('btnSearchAddressCheckout');
        const addrInput = document.getElementById('checkoutAddress');
        if (btnSearch && addrInput) {
            btnSearch.addEventListener('click', (e) => {
                e.preventDefault();
                window.openDaumPostcode('checkoutAddress', 'checkoutAddressDetail');
            });
            addrInput.addEventListener('click', (e) => {
                e.preventDefault();
                window.openDaumPostcode('checkoutAddress', 'checkoutAddressDetail');
            });
            clearInterval(checkInterval);
        }
    }, 500);
});

