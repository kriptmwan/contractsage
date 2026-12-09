// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// DemoVault: a small vault with three real findings for the demo.
// Expected audit result: 2 High (reentrancy, unprotected rescue)
// + 1 Medium (unchecked low-level call).
contract DemoVault {
    mapping(address => uint256) public balances;
    address public owner;

    constructor() {
        owner = msg.sender;
    }

    function deposit() public payable {
        balances[msg.sender] += msg.value;
    }

    function withdraw(uint256 amount) public {
        require(balances[msg.sender] >= amount, "insufficient");
        (bool sent, ) = msg.sender.call{value: amount}("");
        require(sent, "transfer failed");
        balances[msg.sender] -= amount;
    }

    function rescue() public {
        payable(owner).transfer(address(this).balance);
    }

    function emergencyCall(address target, bytes memory data) public onlyOwner {
        target.call(data);
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }
}
