// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title IERC5192 - Minimal Soulbound NFTs Standard
 * @dev EIP-5192 표준 인터페이스: 토큰의 영구 잠금(양도 불가) 상태를 정의합니다.
 */
interface IERC5192 {
    /// @notice 토큰이 잠겨(양도 불가) 있을 때 발생하는 이벤트
    event Locked(uint256 tokenId);

    /// @notice 토큰의 잠금 상태를 반환 (SBT는 항상 true)
    function locked(uint256 tokenId) external view returns (bool);
}

/**
 * @title SoulboundIdentitySBT
 * @notice DID(탈중앙화 신원증명)와 연동되는 양도 불가능한 소울바운드 토큰(SBT) 스마트 컨트랙트
 * @dev 한 번 발행(Mint)되면 타인에게 전송(Transfer)하거나 승인(Approve)할 수 없습니다.
 */
contract SoulboundIdentitySBT is IERC5192 {
    string public name = "Web3 2026 Verified Identity SBT";
    string public symbol = "VID-SBT";

    error SoulboundTransferNotAllowed();
    error AlreadyHasSBT();
    error TokenDoesNotExist();
    error NotAuthorized();

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event IdentitySBTMinted(
        address indexed owner,
        uint256 indexed tokenId,
        string did,
        bytes32 credentialHash,
        uint256 issuedAt
    );
    event IdentitySBTRevoked(address indexed owner, uint256 indexed tokenId);

    struct IdentityRecord {
        string did;              // 예: did:ethr:sepolia:0x3888...
        bytes32 credentialHash;  // W3C Verifiable Credential(VC)의 Keccak256 해시
        uint256 issuedAt;        // 발급 블록 타임스탬프
        bool active;             // 유효 여부
    }

    uint256 private _nextTokenId = 1;
    address public immutable issuer;

    mapping(uint256 => address) private _owners;
    mapping(address => uint256) public tokenOfOwner;
    mapping(uint256 => IdentityRecord) public identityRecords;

    constructor() {
        issuer = msg.sender;
    }

    /**
     * @notice ERC-5192 표준: SBT는 영구적으로 잠겨 있으므로 항상 true를 반환합니다.
     */
    function locked(uint256 tokenId) external view override returns (bool) {
        if (_owners[tokenId] == address(0)) revert TokenDoesNotExist();
        return true;
    }

    /**
     * @notice 특정 지갑이 유효한 SBT를 보유하고 있는지 확인합니다.
     */
    function hasValidSBT(address account) external view returns (bool) {
        uint256 tokenId = tokenOfOwner[account];
        if (tokenId == 0) return false;
        return identityRecords[tokenId].active;
    }

    /**
     * @notice 사용자의 DID와 신원 증명 해시(credentialHash)를 담아 SBT를 발행(Mint)합니다.
     * @dev 1인당 1개의 고유 신원 SBT만 발행 가능합니다.
     */
    function mintIdentitySBT(
        string calldata did,
        bytes32 credentialHash
    ) external returns (uint256) {
        if (tokenOfOwner[msg.sender] != 0) revert AlreadyHasSBT();

        uint256 tokenId = _nextTokenId++;
        _owners[tokenId] = msg.sender;
        tokenOfOwner[msg.sender] = tokenId;

        identityRecords[tokenId] = IdentityRecord({
            did: did,
            credentialHash: credentialHash,
            issuedAt: block.timestamp,
            active: true
        });

        emit Transfer(address(0), msg.sender, tokenId);
        emit Locked(tokenId);
        emit IdentitySBTMinted(msg.sender, tokenId, did, credentialHash, block.timestamp);

        return tokenId;
    }

    /**
     * @notice 토큰 소유자 조회 (ERC-721 호환)
     */
    function ownerOf(uint256 tokenId) external view returns (address) {
        address owner = _owners[tokenId];
        if (owner == address(0)) revert TokenDoesNotExist();
        return owner;
    }

    /**
     * @notice 지갑의 SBT 보유 수량 조회 (0 또는 1)
     */
    function balanceOf(address owner) external view returns (uint256) {
        return tokenOfOwner[owner] != 0 ? 1 : 0;
    }

    /**
     * @notice [핵심] SBT는 타인에게 양도/전송할 수 없도록 모든 전송 함수를 차단합니다.
     */
    function transferFrom(address, address, uint256) external pure {
        revert SoulboundTransferNotAllowed();
    }

    function safeTransferFrom(address, address, uint256) external pure {
        revert SoulboundTransferNotAllowed();
    }

    function safeTransferFrom(address, address, uint256, bytes calldata) external pure {
        revert SoulboundTransferNotAllowed();
    }

    function approve(address, uint256) external pure {
        revert SoulboundTransferNotAllowed();
    }

    function setApprovalForAll(address, bool) external pure {
        revert SoulboundTransferNotAllowed();
    }
}
