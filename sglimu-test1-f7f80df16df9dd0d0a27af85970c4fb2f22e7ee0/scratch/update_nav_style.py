style_path = r"sglimu-test1-f7f80df16df9dd0d0a27af85970c4fb2f22e7ee0\style.css"

with open(style_path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. PC Mega dropdown styles
target_css_old = """.gnb .submenu a:hover {
    color: var(--color-accent);
    background: rgba(0,0,0,0.03);
}"""

target_css_new = """.gnb .submenu a:hover {
    color: var(--color-accent);
    background: rgba(0,0,0,0.03);
}

/* =========================================================
   Mega Menu Dropdown (메가 드롭다운 메뉴 - 컬럼 나열형)
   ========================================================= */
.gnb > ul > li {
    position: relative;
}

/* 첫 번째 대분류 메뉴는 화면 왼쪽 넘침 방지 */
.gnb > ul > li:first-child .submenu {
    left: 0;
    transform: translateY(10px);
}
.gnb > ul > li:first-child:hover .submenu {
    transform: translateY(0);
}

/* 마지막 대분류 메뉴는 오른쪽 넘침 방지 */
.gnb > ul > li:last-child .submenu {
    left: auto;
    right: 0;
    transform: translateY(10px);
}
.gnb > ul > li:last-child:hover .submenu {
    transform: translateY(0);
}

.gnb .submenu.mega-dropdown {
    width: max-content;
    max-width: 92vw;
    padding: 24px 28px;
    border-radius: 16px;
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.12), 0 4px 12px rgba(0, 0, 0, 0.04);
    border: 1px solid rgba(0, 0, 0, 0.07);
    background: #ffffff;
    z-index: 1000;
}

.gnb .mega-dropdown-inner {
    display: flex;
    flex-direction: row;
    align-items: stretch;
    gap: 24px;
}

.gnb .mega-col {
    display: flex;
    flex-direction: column;
    min-width: 135px;
    max-width: 200px;
}

/* 컬럼 간 세로 구분선 */
.gnb .mega-col:not(:last-child) {
    border-right: 1px solid #f1f3f5;
    padding-right: 22px;
}

/* 중분류 타이틀 */
.gnb .mega-col-title {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    font-size: 0.98rem !important;
    font-weight: 700 !important;
    color: #1e293b !important;
    padding: 0 0 8px 0 !important;
    margin-bottom: 10px !important;
    border-bottom: 2px solid var(--color-primary, #0088cc) !important;
    text-decoration: none !important;
    background: none !important;
    transition: all 0.2s ease !important;
    white-space: nowrap !important;
}

.gnb .mega-col-title i {
    font-size: 0.72rem !important;
    color: #94a3b8 !important;
    margin-left: 6px !important;
    transition: transform 0.2s ease, color 0.2s ease !important;
}

.gnb .mega-col-title:hover {
    color: var(--color-primary, #0088cc) !important;
    background: none !important;
}

.gnb .mega-col-title:hover i {
    color: var(--color-primary, #0088cc) !important;
    transform: translateX(3px) !important;
}

/* 소분류 리스트 */
.gnb .mega-sub-list {
    list-style: none !important;
    padding: 0 !important;
    margin: 0 !important;
    display: flex !important;
    flex-direction: column !important;
    gap: 3px !important;
}

.gnb .mega-sub-list li {
    margin: 0 !important;
    padding: 0 !important;
    width: 100% !important;
}

.gnb .mega-sub-link {
    display: block !important;
    font-size: 0.88rem !important;
    font-weight: 500 !important;
    color: #64748b !important;
    padding: 5px 8px !important;
    border-radius: 6px !important;
    text-decoration: none !important;
    transition: all 0.18s ease !important;
    white-space: nowrap !important;
    text-align: left !important;
}

.gnb .mega-sub-link:hover {
    color: var(--color-primary, #0088cc) !important;
    background-color: #f1f5f9 !important;
    padding-left: 12px !important;
    font-weight: 600 !important;
}"""

if target_css_old in content:
    content = content.replace(target_css_old, target_css_new)
    print("PC Mega dropdown styles added!")
else:
    print("target_css_old NOT found!")

# 2. Mobile Responsive styles
mobile_target_old = """    .gnb .has-submenu.active .submenu,
    .gnb .has-submenu:hover .submenu {
        display: flex;
        transform: none !important;
    }"""

mobile_target_new = """    .gnb .has-submenu.active .submenu,
    .gnb .has-submenu:hover .submenu {
        display: flex;
        transform: none !important;
    }

    /* Mobile Mega Menu styles */
    .gnb .submenu.mega-dropdown {
        position: static !important;
        transform: none !important;
        width: 100% !important;
        max-width: 100% !important;
        box-shadow: none !important;
        border: none !important;
        border-radius: 0 !important;
        padding: 12px 18px !important;
        background: #f8fafc !important;
    }

    .gnb .mega-dropdown-inner {
        flex-direction: column !important;
        gap: 16px !important;
        width: 100% !important;
    }

    .gnb .mega-col {
        width: 100% !important;
        min-width: 100% !important;
        max-width: 100% !important;
    }

    .gnb .mega-col:not(:last-child) {
        border-right: none !important;
        padding-right: 0 !important;
        border-bottom: 1px dashed #e2e8f0 !important;
        padding-bottom: 12px !important;
    }

    .gnb .mega-col-title {
        font-size: 0.95rem !important;
        padding-bottom: 6px !important;
        margin-bottom: 8px !important;
        border-bottom-width: 1px !important;
    }

    .gnb .mega-sub-list {
        display: grid !important;
        grid-template-columns: repeat(2, 1fr) !important;
        gap: 4px 8px !important;
        padding-left: 4px !important;
    }

    .gnb .mega-sub-link {
        font-size: 0.84rem !important;
        padding: 5px 6px !important;
    }"""

if mobile_target_old in content:
    content = content.replace(mobile_target_old, mobile_target_new)
    print("Mobile Mega dropdown styles added!")
else:
    print("mobile_target_old NOT found!")

with open(style_path, "w", encoding="utf-8") as f:
    f.write(content)
print("Saved style.css successfully!")
